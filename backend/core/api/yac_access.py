"""Grant and remove the yac_user role through Auth0's Management API.

The admin service calls these when an admin approves or revokes a YAC access
request. Auth0 is what enforces access: YAC refuses tokens to anyone without
the role.
"""

import logging
from urllib.parse import quote

import requests
from django.conf import settings
from django.core.cache import cache

TOKEN_CACHE_KEY = "auth0-management-token"

logger = logging.getLogger(__name__)


class Auth0ManagementError(Exception):
    pass


def _reason(response) -> str:
    # The token endpoint explains in `error_description`, the Management API
    # in `message`; either tells the admin what to fix without Auth0's logs.
    try:
        body = response.json()
    except ValueError:
        return ""
    if not isinstance(body, dict):
        return ""
    reason = body.get("error_description") or body.get("message")
    return f" {reason}" if reason else ""


def _base() -> str:
    # Typed into an env file by hand, so accept it with or without the "/".
    return settings.AUTH0_MGMT_DOMAIN.rstrip("/") + "/"


def _token() -> str:
    if token := cache.get(TOKEN_CACHE_KEY):
        return token
    if not (settings.AUTH0_MGMT_CLIENT_ID and settings.AUTH0_MGMT_CLIENT_SECRET):
        raise Auth0ManagementError("AUTH0_MGMT_CLIENT_ID and _SECRET aren't set.")
    response = requests.post(
        f"{_base()}oauth/token",
        json={
            "grant_type": "client_credentials",
            "client_id": settings.AUTH0_MGMT_CLIENT_ID,
            "client_secret": settings.AUTH0_MGMT_CLIENT_SECRET,
            "audience": f"{_base()}api/v2/",
        },
        timeout=10,
    )
    if not response.ok:
        raise Auth0ManagementError(
            f"Auth0 token request failed ({response.status_code}).{_reason(response)}"
        )
    body = response.json()
    # Renew a minute early so a request never carries an expiring token.
    cache.set(TOKEN_CACHE_KEY, body["access_token"], body["expires_in"] - 60)
    return body["access_token"]


def _change_role(method: str, auth0_user_id: str) -> None:
    if not settings.YAC_AUTH0_ROLE_ID:
        raise Auth0ManagementError("YAC_AUTH0_ROLE_ID isn't set.")
    user = quote(auth0_user_id, safe="")
    response = requests.request(
        method,
        f"{_base()}api/v2/users/{user}/roles",
        json={"roles": [settings.YAC_AUTH0_ROLE_ID]},
        headers={"Authorization": f"Bearer {_token()}"},
        timeout=10,
    )
    if not response.ok:
        if response.status_code in (401, 403):
            # Scopes or the secret may have been fixed since; don't keep
            # sending the old token for the rest of its day.
            cache.delete(TOKEN_CACHE_KEY)
        raise Auth0ManagementError(
            f"Auth0 refused the role change ({response.status_code})."
            + _reason(response)
        )


def _change_role_or_report(method: str, auth0_user_id: str) -> None:
    try:
        _change_role(method, auth0_user_id)
    except requests.RequestException as error:
        # A timeout or DNS failure would otherwise show the admin a 500 page.
        raise Auth0ManagementError(
            f"Couldn't reach Auth0 ({type(error).__name__})."
        ) from error


def grant_yac_role(auth0_user_id: str) -> None:
    _change_role_or_report("POST", auth0_user_id)


def remove_yac_role(auth0_user_id: str) -> None:
    _change_role_or_report("DELETE", auth0_user_id)


def _slack_text(value: str) -> str:
    # Slack reads <…> as mentions and links; escape its three control
    # characters, and keep a name on one line so it can't fake another line.
    value = " ".join(value.split())
    return value.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def notify_slack_of_request(user, host: str) -> None:
    """Tell the team in Slack that someone asked for access. The host tells
    dev from prod. A failure is logged, never shown to the person asking."""
    if not settings.SLACK_YAC_WEBHOOK_URL:
        return
    name = _slack_text(f"{user.first_name} {user.last_name}")
    email = _slack_text(user.email) or _slack_text(user.username)
    who = f"{name} ({email})" if name else email
    try:
        response = requests.post(
            settings.SLACK_YAC_WEBHOOK_URL,
            json={
                "text": f"{who} requested AI access on {host}.",
                "unfurl_links": False,
                "unfurl_media": False,
            },
            timeout=5,
        )
        response.raise_for_status()
    except requests.RequestException as error:
        # Not the exception itself: its text holds the webhook URL, a secret.
        status = getattr(error.response, "status_code", None)
        logger.warning(
            "Slack notification of a YAC access request failed: %s %s",
            type(error).__name__,
            status,
        )
