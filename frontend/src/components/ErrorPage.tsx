import { useAuth0 } from "@auth0/auth0-react";
import Button from "@mui/material/Button";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { WarningCircle } from "@phosphor-icons/react";
import type { PropsWithChildren, ReactNode } from "react";
import { LinkButton } from "@/features/navigation/components/Links";
import { CVH_BLUE } from "@/theme";

const REPORT_EMAIL = "hidive@hms.harvard.edu";

export const ERROR_PAGE_BUTTON_SX = {
  px: 1.5,
  py: 1,
  borderRadius: 2,
} as const;

function ReportEmail() {
  return (
    <Link
      href={`mailto:${REPORT_EMAIL}`}
      underline="hover"
      sx={{ color: CVH_BLUE }}
    >
      {REPORT_EMAIL}
    </Link>
  );
}

function HomeButton() {
  return (
    <LinkButton to="/" variant="contained" sx={ERROR_PAGE_BUTTON_SX}>
      Return to Homepage
    </LinkButton>
  );
}

/** A full-page error: warning icon, title, message and actions. */
export default function ErrorPage({
  title,
  actions,
  icon = <WarningCircle size={64} color="#A83A3A" aria-hidden />,
  children,
}: PropsWithChildren<{ title: string; actions: ReactNode; icon?: ReactNode }>) {
  return (
    <Stack
      spacing={4}
      sx={{
        alignItems: "center",
        textAlign: "center",
        color: "#212121",
        px: 2,
        py: { xs: 10, md: 25 },
      }}
    >
      {icon}
      <Typography variant="h1">{title}</Typography>
      <Stack sx={{ maxWidth: 640 }}>{children}</Stack>
      {actions}
    </Stack>
  );
}

export function NotFoundPage() {
  return (
    <ErrorPage title="Page Not Found" actions={<HomeButton />}>
      <Typography>
        If this page should exist, submit a report to <ReportEmail />.
      </Typography>
    </ErrorPage>
  );
}

/** A failed request or a crash: nothing the user did, so try again. */
export function ServerErrorPage() {
  return (
    <ErrorPage title="Something Went Wrong" actions={<HomeButton />}>
      <Typography>
        This page couldn't be loaded. Try again later. If the problem continues,
        submit a report to <ReportEmail />.
      </Typography>
    </ErrorPage>
  );
}

/**
 * Signed out, or a session that can't be renewed: log in or sign up, then
 * come back here. Signed in: the API answers a workspace the user can't read
 * the same as a missing one, so this covers both.
 */
export function AccessDeniedPage({
  sessionExpired = false,
}: {
  sessionExpired?: boolean;
}) {
  const { isAuthenticated, loginWithRedirect } = useAuth0();

  if (isAuthenticated && !sessionExpired) {
    return (
      <ErrorPage title="Access Denied" actions={<HomeButton />}>
        <Typography>
          Your account does not have permission to view this page.
        </Typography>
        <Typography>
          If you should have access, contact any workspace admins or submit a
          report to <ReportEmail />.
        </Typography>
      </ErrorPage>
    );
  }

  const login = (screenHint?: "signup") =>
    loginWithRedirect({
      appState: { returnTo: window.location.pathname + window.location.search },
      authorizationParams: screenHint && { screen_hint: screenHint },
    });

  return (
    <ErrorPage
      title="Access Denied"
      actions={
        <Stack spacing={1}>
          <Button
            variant="contained"
            onClick={() => login()}
            sx={ERROR_PAGE_BUTTON_SX}
          >
            Log In
          </Button>
          <Button
            variant="outlined"
            onClick={() => login("signup")}
            sx={{
              ...ERROR_PAGE_BUTTON_SX,
              color: "#212121",
              borderColor: "#C8CCCE",
              bgcolor: "common.white",
            }}
          >
            Create an Account
          </Button>
        </Stack>
      }
    >
      <Typography>
        You must be logged in to view this page. Log in or create an account to
        continue.
      </Typography>
    </ErrorPage>
  );
}
