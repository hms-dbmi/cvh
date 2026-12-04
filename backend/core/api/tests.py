from unittest.mock import patch

from django.test import TestCase, TransactionTestCase, override_settings

from .cfdb import CfdbDispatchResult, CfdbError, _parse_job_id
from .models import Dataset


class DatasetProcessingStatusTests(TestCase):
    """Processing status is only set to NEEDED for library-sourced datasets
    (i.e. those with cfdb_dcc + cfdb_id populated). User-added datasets stay
    NOT_NEEDED regardless of file_type.
    """

    def _create(self, file_type: str, **kwargs) -> Dataset:
        return Dataset.objects.create(
            name=f"t-{file_type}",
            source_url="https://example.com/file",
            file_type=file_type,
            data_type="genomic",
            **kwargs,
        )

    def test_non_processable_format_starts_not_needed(self):
        dataset = self._create("bigwig")
        self.assertEqual(
            dataset.processing_status,
            Dataset.ProcessingStatus.NOT_NEEDED,
        )

    def test_user_added_processable_format_stays_not_needed(self):
        # A BAM the user pasted via URL+index is not library-sourced, so it
        # doesn't go through cfdb regardless of being a "processable" type.
        dataset = self._create("bam")
        self.assertEqual(
            dataset.processing_status,
            Dataset.ProcessingStatus.NOT_NEEDED,
        )

    def test_library_sourced_processable_starts_needed(self):
        for ft in ("bam", "sam", "vcf", "gff", "gtf", "bed", "bigbed"):
            with self.subTest(file_type=ft):
                dataset = self._create(ft, cfdb_dcc="encode", cfdb_id="ENCFF123")
                self.assertEqual(
                    dataset.processing_status,
                    Dataset.ProcessingStatus.NEEDED,
                )

    def test_library_sourced_non_processable_stays_not_needed(self):
        # cfdb backing doesn't matter for formats that don't need processing
        # (e.g. bigwig). Belt-and-suspenders: even if such a row showed up,
        # we shouldn't enqueue it for processing.
        dataset = self._create("bigwig", cfdb_dcc="encode", cfdb_id="ENCFF1")
        self.assertEqual(
            dataset.processing_status,
            Dataset.ProcessingStatus.NOT_NEEDED,
        )

    def test_library_sourced_processable_is_case_insensitive(self):
        dataset = self._create("BAM", cfdb_dcc="encode", cfdb_id="X")
        self.assertEqual(
            dataset.processing_status,
            Dataset.ProcessingStatus.NEEDED,
        )

    def test_update_preserves_processing_status(self):
        dataset = self._create("bam", cfdb_dcc="encode", cfdb_id="X")
        dataset.processing_status = Dataset.ProcessingStatus.STARTED
        dataset.processing_job_id = "job-123"
        dataset.save()

        dataset.refresh_from_db()
        self.assertEqual(
            dataset.processing_status,
            Dataset.ProcessingStatus.STARTED,
        )
        self.assertEqual(dataset.processing_job_id, "job-123")


class ParseJobIdTests(TestCase):
    """Job ID extraction from cfdb's `Location` header. cfdb may use a
    relative path or absolute URL, both must work.
    """

    def test_relative_path(self):
        self.assertEqual(_parse_job_id("/jobs/abc-123"), "abc-123")

    def test_absolute_url(self):
        self.assertEqual(
            _parse_job_id("https://cfdb.vis-api.link/jobs/abc-123"),
            "abc-123",
        )

    def test_trailing_slash(self):
        self.assertEqual(_parse_job_id("/jobs/abc-123/"), "abc-123")

    def test_missing(self):
        self.assertIsNone(_parse_job_id(""))

    def test_unrelated_path(self):
        self.assertIsNone(_parse_job_id("/data/encode/X"))


class DispatchProcessingTests(TestCase):
    """`dispatch_processing` parses cfdb's response into a CfdbDispatchResult.
    The function does the HTTP call; tests stub `requests.get`.
    """

    def _mock_response(self, status_code: int, location: str | None = None):
        from unittest.mock import MagicMock

        mock = MagicMock()
        mock.__enter__.return_value = mock
        mock.__exit__.return_value = False
        mock.status_code = status_code
        mock.headers = {"Location": location} if location else {}
        return mock

    def test_202_returns_job_id(self):
        from .cfdb import dispatch_artifact

        with patch(
            "api.cfdb.requests.get",
            return_value=self._mock_response(202, "/jobs/xyz"),
        ):
            result = dispatch_artifact("encode", "ENCFF1", kind="data")
        self.assertEqual(result, CfdbDispatchResult(202, "xyz"))

    def test_200_returns_no_job_id(self):
        from .cfdb import dispatch_artifact

        with patch(
            "api.cfdb.requests.get",
            return_value=self._mock_response(200),
        ):
            result = dispatch_artifact("encode", "ENCFF1", kind="data")
        self.assertEqual(result, CfdbDispatchResult(200, None))

    def test_unexpected_status_raises(self):
        from .cfdb import dispatch_artifact

        with (
            patch(
                "api.cfdb.requests.get",
                return_value=self._mock_response(500),
            ),
            self.assertRaises(CfdbError),
        ):
            dispatch_artifact("encode", "ENCFF1", kind="data")

    def test_202_without_location_raises(self):
        from .cfdb import dispatch_artifact

        with (
            patch(
                "api.cfdb.requests.get",
                return_value=self._mock_response(202),
            ),
            self.assertRaises(CfdbError),
        ):
            dispatch_artifact("encode", "ENCFF1", kind="data")


class AddWorkspaceMemberTests(TestCase):
    """POST /api/workspaces/<uuid>/members. The frontend branches on the
    `user_not_found` code to tell the inviter the email has no account, so
    that contract is asserted exactly.
    """

    def setUp(self):
        from django.contrib.auth.models import User

        from .models import Project, ProjectMember

        self.admin = User.objects.create(username="admin", email="admin@example.com")
        self.project = Project.objects.create(name="Shared", user_key=self.admin)
        ProjectMember.objects.create(
            project_key=self.project, user_key=self.admin, permissions=3
        )

        # Skip Auth0 JWT verification; authenticate every request as the admin.
        auth_patch = patch("api.auth.Authorized.authenticate", return_value=self.admin)
        auth_patch.start()
        self.addCleanup(auth_patch.stop)

    def _invite(self, email: str):
        return self.client.post(
            f"/api/workspaces/{self.project.uuid}/members",
            data={"email": email},
            content_type="application/json",
            HTTP_AUTHORIZATION="Bearer test-token",
        )

    def test_unknown_email_returns_user_not_found(self):
        from .models import ProjectMember

        response = self._invite("nobody@example.com")

        self.assertEqual(response.status_code, 404)
        self.assertEqual(response.json()["code"], "user_not_found")
        self.assertEqual(
            ProjectMember.objects.filter(project_key=self.project).count(), 1
        )

    def test_known_email_adds_read_member(self):
        from django.contrib.auth.models import User

        from .models import ProjectMember

        invitee = User.objects.create(username="invitee", email="invitee@example.com")

        response = self._invite("invitee@example.com")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"success": True})
        member = ProjectMember.objects.get(project_key=self.project, user_key=invitee)
        self.assertEqual(member.permissions, 1)

    def test_existing_member_returns_already_member(self):
        from django.contrib.auth.models import User

        from .models import ProjectMember

        invitee = User.objects.create(username="invitee", email="invitee@example.com")
        ProjectMember.objects.create(
            project_key=self.project, user_key=invitee, permissions=2
        )

        response = self._invite("invitee@example.com")

        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.json()["code"], "already_member")
        # Still one row, with the permission they already had.
        member = ProjectMember.objects.get(project_key=self.project, user_key=invitee)
        self.assertEqual(member.permissions, 2)

    def test_inviting_yourself_keeps_your_access(self):
        from .models import ProjectMember

        response = self._invite("admin@example.com")

        self.assertEqual(response.status_code, 409)
        # A duplicate row used to make the workspace itself fail to load.
        workspace = self.client.get(
            f"/api/workspaces/{self.project.uuid}",
            HTTP_AUTHORIZATION="Bearer test-token",
        )
        self.assertEqual(workspace.status_code, 200)
        self.assertEqual(workspace.json()["permissions"], 3)
        self.assertEqual(
            ProjectMember.objects.filter(project_key=self.project).count(), 1
        )


class RemoveDuplicateMembersMigrationTests(TransactionTestCase):
    """0034 collapses duplicate memberships before adding its constraint, so
    it has to cope with the duplicates production may already hold."""

    def _migrate(self, target):
        from django.db import connection
        from django.db.migrations.executor import MigrationExecutor

        executor = MigrationExecutor(connection)
        executor.loader.build_graph()
        executor.migrate([("api", target)])
        return executor.loader.project_state([("api", target)]).apps

    def test_keeps_the_highest_permission_row(self):
        apps = self._migrate("0033_rename_vitessce_file_types")
        User = apps.get_model("auth", "User")
        Project = apps.get_model("api", "Project")
        ProjectMember = apps.get_model("api", "ProjectMember")
        user = User.objects.create(username="dup", email="dup@example.com")
        project = Project.objects.create(name="Dup", user_key=user)
        for permissions in (1, 3, 2):
            ProjectMember.objects.create(
                project_key=project, user_key=user, permissions=permissions
            )

        apps = self._migrate("0034_unique_project_member")

        rows = apps.get_model("api", "ProjectMember").objects.filter(
            project_key_id=project.pk, user_key_id=user.pk
        )
        self.assertEqual(list(rows.values_list("permissions", flat=True)), [3])


class MergeDuplicateTagsMigrationTests(TransactionTestCase):
    """0037 merges duplicate tags before adding its constraint, keeping what
    each dataset was tagged with."""

    _migrate = RemoveDuplicateMembersMigrationTests._migrate

    def test_moves_datasets_onto_one_tag(self):
        apps = self._migrate("0036_yac_access_request")
        User = apps.get_model("auth", "User")
        Project = apps.get_model("api", "Project")
        Dataset = apps.get_model("api", "Dataset")
        Tag = apps.get_model("api", "Tag")
        user = User.objects.create(username="dup", email="dup@example.com")
        project = Project.objects.create(name="Dup", user_key=user)
        first, second = (
            Tag.objects.create(key="assay", tag="ChIP-seq", project_key=project)
            for _ in range(2)
        )
        # Tags without a workspace aren't covered by the constraint.
        Tag.objects.create(key="assay", tag="ChIP-seq")
        Tag.objects.create(key="assay", tag="ChIP-seq")
        dataset = Dataset.objects.create(
            name="a.bw", file_type="bigwig", assembly="hg38", project_key=project
        )
        dataset.tags.add(second)

        apps = self._migrate("0037_tag_unique_per_workspace")

        Tag = apps.get_model("api", "Tag")
        rows = Tag.objects.filter(project_key_id=project.pk)
        self.assertEqual(list(rows.values_list("pk", flat=True)), [first.pk])
        dataset = apps.get_model("api", "Dataset").objects.get(pk=dataset.pk)
        self.assertEqual(list(dataset.tags.values_list("pk", flat=True)), [first.pk])
        self.assertEqual(Tag.objects.filter(project_key=None).count(), 2)

    def test_merges_tags_that_differ_only_by_whitespace(self):
        apps = self._migrate("0036_yac_access_request")
        User = apps.get_model("auth", "User")
        Project = apps.get_model("api", "Project")
        VisualizationConf = apps.get_model("api", "VisualizationConf")
        Tag = apps.get_model("api", "Tag")
        user = User.objects.create(username="ws", email="ws@example.com")
        project = Project.objects.create(name="Ws", user_key=user)
        padded = Tag.objects.create(key="assay", tag=" ChIP-seq", project_key=project)
        trailing = Tag.objects.create(
            key="assay ", tag="ChIP-seq ", project_key=project
        )
        # Alone, but padded: trimmed so a new "Hi-C" finds it.
        lone = Tag.objects.create(key="assay", tag=" Hi-C ", project_key=project)
        viz = VisualizationConf.objects.create(project_key=project, name="Viz")
        viz.tags.add(trailing)

        apps = self._migrate("0037_tag_unique_per_workspace")

        Tag = apps.get_model("api", "Tag")
        rows = Tag.objects.filter(project_key_id=project.pk).order_by("pk")
        self.assertEqual(
            list(rows.values_list("pk", "key", "tag")),
            [(padded.pk, "assay", "ChIP-seq"), (lone.pk, "assay", "Hi-C")],
        )
        viz = apps.get_model("api", "VisualizationConf").objects.get(pk=viz.pk)
        self.assertEqual(list(viz.tags.values_list("pk", flat=True)), [padded.pk])


class CreateResponseTests(TestCase):
    """POST /api/workspaces and POST /api/datasets return the created
    record (uuid included), so API clients can act on it without a
    follow-up lookup.
    """

    def setUp(self):
        from django.contrib.auth.models import User

        from .models import Project, ProjectMember

        self.user = User.objects.create(username="owner", email="owner@example.com")
        self.project = Project.objects.create(name="Mine", user_key=self.user)
        ProjectMember.objects.create(
            project_key=self.project, user_key=self.user, permissions=3
        )

        auth_patch = patch("api.auth.Authorized.authenticate", return_value=self.user)
        auth_patch.start()
        self.addCleanup(auth_patch.stop)

    def _post(self, path: str, data: dict):
        return self.client.post(
            path,
            data=data,
            content_type="application/json",
            HTTP_AUTHORIZATION="Bearer test-token",
        )

    def test_create_workspace_returns_workspace(self):
        from .models import Project

        response = self._post(
            "/api/workspaces",
            {"name": "New", "description": "", "private": True},
        )

        self.assertEqual(response.status_code, 201)
        body = response.json()
        created = Project.objects.get(name="New")
        self.assertEqual(body["uuid"], str(created.uuid))
        self.assertEqual(body["permissions"], 3)
        self.assertEqual(body["datasets_count"], 0)
        # The backend seeds every new workspace with one visualization.
        self.assertEqual(body["visualizations_count"], 1)
        self.assertEqual(body["created_by"]["username"], "owner")

    def test_create_dataset_returns_dataset(self):
        response = self._post(
            "/api/datasets",
            {
                "workspace_uuid": str(self.project.uuid),
                "tool": "vitessce",
                "dataset": {
                    "name": "Cells",
                    "source_url": "https://example.com/cells.h5ad",
                    "file_type": "anndata.h5ad",
                },
            },
        )

        self.assertEqual(response.status_code, 201)
        body = response.json()
        created = Dataset.objects.get(name="Cells")
        self.assertEqual(body["uuid"], str(created.uuid))
        self.assertEqual(body["tool"], "vitessce")
        self.assertEqual(body["tags"], [])

    def test_create_dataset_attaches_tags(self):
        from .models import Tag

        chip = {"key": "assay", "tag": "ChIP-seq"}
        response = self._post(
            "/api/datasets",
            {
                "workspace_uuid": str(self.project.uuid),
                "tool": "vitessce",
                "dataset": {
                    "name": "Cells",
                    "source_url": "https://example.com/cells.h5ad",
                    "file_type": "anndata.h5ad",
                    # Repeated, as a client might; it's one tag.
                    "tags": [chip, chip, {"key": "lab", "tag": "x" * 255}],
                },
            },
        )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(
            sorted((t["key"], t["tag"]) for t in response.json()["tags"]),
            [("assay", "ChIP-seq"), ("lab", "x" * 255)],
        )
        self.assertEqual(Tag.objects.filter(project_key=self.project).count(), 2)

    def test_create_dataset_refuses_tags_without_a_workspace(self):
        response = self._post(
            "/api/datasets",
            {
                "dataset": {
                    "name": "a.bw",
                    "source_url": "https://example.com/a.bw",
                    "file_type": "bigwig",
                    "data_type": "bigwig",
                    "assembly": "hg38",
                    "tags": [{"key": "assay", "tag": "ChIP-seq"}],
                },
            },
        )

        self.assertEqual(response.status_code, 422)
        self.assertFalse(Dataset.objects.exists())


class BulkCreateDatasetsTests(TestCase):
    """POST /api/datasets/bulk adds many files to a workspace in one request:
    all or none, skipping files already there."""

    def setUp(self):
        from django.contrib.auth.models import User

        from .models import Project, ProjectMember

        self.user = User.objects.create(username="owner", email="owner@example.com")
        self.project = Project.objects.create(name="Mine", user_key=self.user)
        ProjectMember.objects.create(
            project_key=self.project, user_key=self.user, permissions=3
        )
        auth_patch = patch("api.auth.Authorized.authenticate", return_value=self.user)
        auth_patch.start()
        self.addCleanup(auth_patch.stop)

    def _bulk(self, datasets, workspace=None):
        return self.client.post(
            "/api/datasets/bulk",
            data={
                "workspace_uuid": str(workspace or self.project.uuid),
                "datasets": datasets,
            },
            content_type="application/json",
            HTTP_AUTHORIZATION="Bearer test-token",
        )

    @staticmethod
    def _bigwig(name, tags=None):
        dataset = {
            "name": name,
            "source_url": f"https://example.com/{name}",
            "file_type": "bigwig",
            "data_type": "bigwig",
            "assembly": "hg38",
        }
        if tags is not None:
            dataset["tags"] = tags
        return dataset

    def test_attaches_tags(self):
        from .models import Tag

        chip = {"key": "assay", "tag": "ChIP-seq"}
        imr90 = {"key": "biosample", "tag": "IMR-90"}

        response = self._bulk(
            [self._bigwig("a.bw", [chip, imr90]), self._bigwig("b.bw", [chip])]
        )

        self.assertEqual(response.status_code, 201)
        # Shared tags are one row each, in this workspace.
        self.assertEqual(Tag.objects.filter(project_key=self.project).count(), 2)
        a = Dataset.objects.get(name="a.bw")
        b = Dataset.objects.get(name="b.bw")
        self.assertEqual(
            sorted(a.tags.values_list("key", "tag")),
            [("assay", "ChIP-seq"), ("biosample", "IMR-90")],
        )
        self.assertEqual(
            list(b.tags.values_list("key", "tag")), [("assay", "ChIP-seq")]
        )

    def test_reuses_workspace_tags(self):
        from .models import Tag

        existing = Tag.objects.create(
            key="assay", tag="ChIP-seq", project_key=self.project
        )

        self._bulk([self._bigwig("a.bw", [{"key": "assay", "tag": "ChIP-seq"}])])

        self.assertEqual(Tag.objects.count(), 1)
        self.assertEqual(list(Dataset.objects.get(name="a.bw").tags.all()), [existing])

    def test_skipped_files_get_no_tags(self):
        from .models import Tag

        self._bulk([self._bigwig("a.bw")])

        self._bulk([self._bigwig("a.bw", [{"key": "assay", "tag": "ChIP-seq"}])])

        self.assertFalse(Dataset.objects.get(name="a.bw").tags.exists())
        self.assertFalse(Tag.objects.exists())

    def test_rejects_long_tags(self):
        from .models import Tag

        response = self._bulk(
            [self._bigwig("a.bw", [{"key": "assay", "tag": "x" * 256}])]
        )

        self.assertEqual(response.status_code, 422)
        self.assertFalse(Dataset.objects.exists())
        self.assertFalse(Tag.objects.exists())

    def test_trims_tags_and_rejects_blank_ones(self):
        from .models import Tag

        response = self._bulk([self._bigwig("a.bw", [{"key": "assay", "tag": "   "}])])
        self.assertEqual(response.status_code, 422)

        self._bulk(
            [
                self._bigwig("a.bw", [{"key": " assay ", "tag": " ChIP-seq"}]),
                self._bigwig("b.bw", [{"key": "assay", "tag": "ChIP-seq "}]),
            ]
        )
        self.assertEqual(
            list(Tag.objects.values_list("key", "tag")), [("assay", "ChIP-seq")]
        )

    def test_creates_every_dataset_with_cfdb_urls(self):
        bam = {
            "name": "reads.bam",
            "file_type": "bam",
            "data_type": "bam",
            "assembly": "hg38",
            "cfdb_dcc": "encode",
            "cfdb_id": "ENCFF1",
        }
        response = self._bulk([self._bigwig("a.bw"), bam])

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json(), {"created": 2, "skipped": 0})
        created = Dataset.objects.get(name="reads.bam")
        self.assertTrue(created.source_url.endswith("/data/encode/ENCFF1"))
        self.assertTrue(created.index_url.endswith("/index/encode/ENCFF1"))
        # Created one by one, so save() still marks cfdb files for processing.
        self.assertEqual(created.processing_status, "needed")

    def test_skips_files_already_in_the_workspace(self):
        self._bulk([self._bigwig("a.bw")])

        response = self._bulk(
            [self._bigwig("a.bw"), self._bigwig("b.bw"), self._bigwig("b.bw")]
        )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json()["skipped"], 2)
        self.assertEqual(
            sorted(Dataset.objects.values_list("name", flat=True)), ["a.bw", "b.bw"]
        )

    def test_skips_are_per_tool(self):
        self._bulk([self._bigwig("a.bw")])

        response = self.client.post(
            "/api/datasets/bulk",
            data={
                "workspace_uuid": str(self.project.uuid),
                "tool": "vitessce",
                "datasets": [self._bigwig("a.bw")],
            },
            content_type="application/json",
            HTTP_AUTHORIZATION="Bearer test-token",
        )

        self.assertEqual(response.json(), {"created": 1, "skipped": 0})
        self.assertEqual(Dataset.objects.filter(name="a.bw").count(), 2)

    def test_cfdb_files_match_by_id_after_a_url_change(self):
        from django.test import override_settings

        bam = {
            "name": "reads.bam",
            "file_type": "bam",
            "data_type": "bam",
            "assembly": "hg38",
            "cfdb_dcc": "encode",
            "cfdb_id": "ENCFF1",
        }
        with override_settings(CFDB_BASE_URL="https://old-cfdb.example"):
            self._bulk([bam])
        with override_settings(CFDB_BASE_URL="https://new-cfdb.example"):
            response = self._bulk([bam])

        self.assertEqual(response.json(), {"created": 0, "skipped": 1})

    def test_a_failure_partway_through_adds_none(self):
        real_save = Dataset.save
        calls = []

        def save_then_fail(dataset, *args, **kwargs):
            calls.append(dataset.name)
            if len(calls) == 2:
                raise RuntimeError("database went away")
            return real_save(dataset, *args, **kwargs)

        self.client.raise_request_exception = False
        with patch.object(Dataset, "save", save_then_fail):
            response = self._bulk([self._bigwig("a.bw"), self._bigwig("b.bw")])

        self.assertEqual(response.status_code, 500)
        self.assertEqual(calls, ["a.bw", "b.bw"])  # the first was written
        self.assertFalse(Dataset.objects.exists())  # and rolled back

    def test_one_bad_dataset_adds_none(self):
        bad = {**self._bigwig("bad.bam"), "file_type": "bam", "data_type": "bam"}
        bad.update(cfdb_dcc="not-a-dcc", cfdb_id="X")

        response = self._bulk([self._bigwig("a.bw"), bad])

        self.assertEqual(response.status_code, 400)
        self.assertFalse(Dataset.objects.exists())

    def test_needs_write_access(self):
        from django.contrib.auth.models import User

        from .models import Project, ProjectMember

        other = User.objects.create(username="other", email="other@example.com")
        theirs = Project.objects.create(name="Theirs", user_key=other)

        response = self._bulk([self._bigwig("a.bw")], workspace=theirs.uuid)
        self.assertEqual(response.status_code, 404)

        # Read access isn't enough.
        ProjectMember.objects.create(
            project_key=theirs, user_key=self.user, permissions=1
        )
        response = self._bulk([self._bigwig("a.bw")], workspace=theirs.uuid)
        self.assertEqual(response.status_code, 404)
        self.assertFalse(Dataset.objects.exists())

    def test_refuses_more_than_500(self):
        response = self._bulk([self._bigwig(f"{i}.bw") for i in range(501)])

        self.assertEqual(response.status_code, 422)
        self.assertFalse(Dataset.objects.exists())


class WorkspacePermissionsTests(TestCase):
    """GET /api/workspaces and /api/workspaces/<uuid> return the caller's
    permission level, so the frontend shows rename and delete only to
    admins. The creator is an admin even if their member row says less,
    since that's how the backend checks admin access.
    """

    def test_permissions_in_list_and_detail(self):
        from django.contrib.auth.models import User

        from .models import Project, ProjectMember

        owner = User.objects.create(username="owner", email="owner@example.com")
        editor = User.objects.create(username="editor", email="editor@example.com")
        viewer = User.objects.create(username="viewer", email="viewer@example.com")
        project = Project.objects.create(name="Shared", user_key=owner)
        ProjectMember.objects.create(project_key=project, user_key=owner, permissions=1)
        ProjectMember.objects.create(
            project_key=project, user_key=editor, permissions=2
        )
        ProjectMember.objects.create(
            project_key=project, user_key=viewer, permissions=1
        )

        for user, expected in [(owner, 3), (editor, 2), (viewer, 1)]:
            with patch("api.auth.Authorized.authenticate", return_value=user):
                listed = self.client.get(
                    "/api/workspaces", HTTP_AUTHORIZATION="Bearer test-token"
                )
                detail = self.client.get(
                    f"/api/workspaces/{project.uuid}",
                    HTTP_AUTHORIZATION="Bearer test-token",
                )
            self.assertEqual(listed.json()["items"][0]["permissions"], expected)
            self.assertEqual(detail.json()["permissions"], expected)

    def test_editor_cannot_rename_or_delete(self):
        from django.contrib.auth.models import User

        from .models import Project, ProjectMember

        owner = User.objects.create(username="owner", email="owner@example.com")
        editor = User.objects.create(username="editor", email="editor@example.com")
        project = Project.objects.create(name="Shared", user_key=owner)
        ProjectMember.objects.create(
            project_key=project, user_key=editor, permissions=2
        )

        url = f"/api/workspaces/{project.uuid}"
        # A refused call raises Project.DoesNotExist, which the test client
        # re-raises instead of returning the 500 a real client gets.
        self.client.raise_request_exception = False
        with patch("api.auth.Authorized.authenticate", return_value=editor):
            renamed = self.client.put(
                url,
                {"name": "Hijacked"},
                content_type="application/json",
                HTTP_AUTHORIZATION="Bearer test-token",
            )
            deleted = self.client.delete(url, HTTP_AUTHORIZATION="Bearer test-token")

        self.assertGreaterEqual(renamed.status_code, 400)
        self.assertGreaterEqual(deleted.status_code, 400)
        project.refresh_from_db()
        self.assertEqual(project.name, "Shared")


class TokenVerificationTests(TestCase):
    """Bad tokens are the caller's problem (401, sign in again); an
    unreachable Auth0 is not (503). Before this, everything except a
    malformed token escaped as a 500."""

    DOMAIN = "https://cvh-test.example/"
    AUDIENCE = "https://api.cvh-test.example"

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        from cryptography.hazmat.primitives.asymmetric import rsa

        cls.private_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)

    def setUp(self):
        import os

        from django.contrib.auth.models import User

        env_patch = patch.dict(
            os.environ, {"AUTH0_DOMAIN": self.DOMAIN, "AUTH0_IDENTIFIER": self.AUDIENCE}
        )
        env_patch.start()
        self.addCleanup(env_patch.stop)

        self.jwks = patch("api.auth.PyJWKClient").start()
        self.addCleanup(patch.stopall)
        self.jwks.return_value.get_signing_key_from_jwt.return_value.key = (
            self.private_key.public_key()
        )

        User.objects.create(username="auth0_tester", email="tester@example.com")

    def _token(self, **overrides):
        import time

        import jwt

        claims = {
            "sub": "auth0|tester",
            "aud": self.AUDIENCE,
            "iss": self.DOMAIN,
            "iat": int(time.time()),
            "exp": int(time.time()) + 3600,
            **overrides,
        }
        return jwt.encode(claims, self.private_key, algorithm="RS256")

    def _get_user(self, token):
        return self.client.get("/api/user", HTTP_AUTHORIZATION=f"Bearer {token}")

    def test_valid_token_is_accepted(self):
        response = self._get_user(self._token())

        self.assertEqual(response.status_code, 200)

    def test_expired_token_is_unauthorized(self):
        import time

        response = self._get_user(self._token(exp=int(time.time()) - 60))

        self.assertEqual(response.status_code, 401)

    def test_token_for_another_audience_is_unauthorized(self):
        response = self._get_user(self._token(aud="https://someone-else.example"))

        self.assertEqual(response.status_code, 401)

    def test_malformed_token_is_unauthorized(self):
        from jwt.exceptions import DecodeError

        self.jwks.return_value.get_signing_key_from_jwt.side_effect = DecodeError()

        response = self._get_user("not-a-jwt")

        self.assertEqual(response.status_code, 401)

    def test_unknown_signing_key_is_unauthorized(self):
        from jwt.exceptions import PyJWKClientError

        self.jwks.return_value.get_signing_key_from_jwt.side_effect = PyJWKClientError(
            "Unable to find a signing key that matches"
        )

        response = self._get_user(self._token())

        self.assertEqual(response.status_code, 401)

    def test_unreachable_auth0_is_service_unavailable(self):
        from jwt.exceptions import PyJWKClientConnectionError

        self.jwks.return_value.get_signing_key_from_jwt.side_effect = (
            PyJWKClientConnectionError("Fail to fetch data from the url")
        )

        response = self._get_user(self._token())

        self.assertEqual(response.status_code, 503)


class GlobalTagsEndpointRemovedTests(TestCase):
    """`GET /api/tags` needed no login and listed every workspace's tags,
    private ones included. Tags are only served per workspace now."""

    def test_global_tag_list_is_gone(self):
        from .models import Project, Tag

        Tag.objects.create(
            tag="embargoed-assay",
            key="assay",
            project_key=Project.objects.create(name="Private", private=True),
        )

        for path in ("/api/tags", "/api/tags?sub_str=embargoed"):
            with self.subTest(path=path):
                response = self.client.get(path)
                self.assertEqual(response.status_code, 404)
                self.assertNotIn(b"embargoed-assay", response.content)


class VisualizationAuthorsTests(TestCase):
    """Authors are linked users: the creator is added on create, and anyone
    added must be a workspace member. Public pages show `name`, so it falls
    back to the email's local part and never carries an email."""

    def setUp(self):
        from django.contrib.auth.models import User

        from .models import Project, ProjectMember, VisualizationConf

        self.owner = User.objects.create(
            username="owner", email="owner@example.com", first_name="Ada"
        )
        self.member = User.objects.create(username="member", email="mem@example.com")
        self.outsider = User.objects.create(username="outsider", email="out@x.org")
        self.project = Project.objects.create(name="Shared", user_key=self.owner)
        for user, permissions in ((self.owner, 3), (self.member, 2)):
            ProjectMember.objects.create(
                project_key=self.project, user_key=user, permissions=permissions
            )
        self.viz = VisualizationConf.objects.create(
            project_key=self.project, name="Viz", published=True
        )

        auth_patch = patch("api.auth.Authorized.authenticate", return_value=self.owner)
        auth_patch.start()
        self.addCleanup(auth_patch.stop)

    def _send(self, method, path, data):
        return getattr(self.client, method)(
            path,
            data=data,
            content_type="application/json",
            HTTP_AUTHORIZATION="Bearer test-token",
        )

    def _set_authors(self, usernames):
        return self._send(
            "put",
            f"/api/visualizations/{self.viz.uuid}/authors",
            {"usernames": usernames},
        )

    def test_create_adds_creator_and_requested_members(self):
        response = self._send(
            "post",
            "/api/visualizations",
            {
                "workspace_uuid": str(self.project.uuid),
                "name": "New",
                "tool": "gosling",
                "author_usernames": ["member"],
            },
        )

        self.assertEqual(response.status_code, 201)
        self.assertCountEqual(
            response.json()["authors"],
            [
                {"username": "owner", "name": "Ada"},
                {"username": "member", "name": "mem"},
            ],
        )

    def test_create_rejects_non_members_and_creates_nothing(self):
        from .models import VisualizationConf

        response = self._send(
            "post",
            "/api/visualizations",
            {
                "workspace_uuid": str(self.project.uuid),
                "name": "New",
                "tool": "gosling",
                "author_usernames": ["outsider"],
            },
        )

        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()["code"], "not_a_member")
        self.assertFalse(VisualizationConf.objects.filter(name="New").exists())

    def test_set_authors_replaces_the_list(self):
        self.viz.authors.set([self.owner])

        response = self._set_authors(["member"])

        self.assertEqual(response.status_code, 200)
        self.assertEqual(list(self.viz.authors.all()), [self.member])

    def test_set_authors_rejects_non_members(self):
        response = self._set_authors(["owner", "outsider"])

        self.assertEqual(response.status_code, 400)
        self.assertIn("outsider", response.json()["detail"])
        self.assertEqual(self.viz.authors.count(), 0)

    def test_former_members_stay_authors(self):
        from .models import ProjectMember

        self.viz.authors.set([self.member])
        ProjectMember.objects.filter(user_key=self.member).delete()

        response = self._set_authors(["owner", "member"])

        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.viz.authors.count(), 2)

    def test_public_visualization_shows_names_not_emails(self):
        self.viz.authors.set([self.owner, self.member])

        response = self.client.get(f"/api/public/visualizations/{self.viz.uuid}")

        self.assertEqual(
            sorted(a["name"] for a in response.json()["authors"]), ["Ada", "mem"]
        )
        self.assertNotIn(b"@example.com", response.content)


# A real webhook in a developer's .env must not get test requests.
@override_settings(SLACK_YAC_WEBHOOK_URL="")
class YacAccessRequestTests(TestCase):
    """GET and POST /api/yac/access: the profile page reads the
    user's AI access state from these, and a request records the Auth0 ID."""

    def setUp(self):
        from django.contrib.auth.models import User

        self.user = User.objects.create(username="google-oauth2_42", email="a@x.org")

        def authenticate(request, token):
            request.auth0_user_id = "google-oauth2|42"
            return self.user

        auth_patch = patch("api.auth.Authorized.authenticate", side_effect=authenticate)
        auth_patch.start()
        self.addCleanup(auth_patch.stop)

    def _get(self):
        return self.client.get("/api/yac/access", HTTP_AUTHORIZATION="Bearer t")

    def _request(self):
        return self.client.post("/api/yac/access", HTTP_AUTHORIZATION="Bearer t")

    def test_new_user_has_not_asked(self):
        self.assertEqual(
            self._get().json(),
            {"status": "none", "requested_at": None, "decided_at": None},
        )

    def test_request_is_pending_and_records_the_auth0_id(self):
        from .models import YacAccessRequest

        response = self._request()

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["status"], "pending")
        self.assertIsNotNone(response.json()["requested_at"])
        access = YacAccessRequest.objects.get(user=self.user)
        self.assertEqual(access.auth0_user_id, "google-oauth2|42")

    def test_cannot_request_again_in_any_state(self):
        from .models import YacAccessRequest

        self._request()
        for status in ("pending", "approved", "declined", "revoked"):
            YacAccessRequest.objects.filter(user=self.user).update(status=status)
            response = self._request()
            with self.subTest(status=status):
                self.assertEqual(response.status_code, 409)
                self.assertEqual(response.json()["code"], "already_requested")
                self.assertEqual(self._get().json()["status"], status)

    @override_settings(SLACK_YAC_WEBHOOK_URL="https://hooks.slack.test/x")
    def test_a_new_request_posts_to_slack_once(self):
        with patch("api.yac_access.requests.post") as post:
            self._request()
            self._request()

        post.assert_called_once()
        self.assertEqual(post.call_args.args, ("https://hooks.slack.test/x",))
        self.assertEqual(
            post.call_args.kwargs["json"]["text"],
            "a@x.org requested AI access on testserver.",
        )

    @override_settings(SLACK_YAC_WEBHOOK_URL="https://hooks.slack.test/x")
    def test_slack_failure_still_records_the_request(self):
        import requests

        error = requests.ConnectionError("Max retries exceeded with url: /x")
        with (
            patch("api.yac_access.requests.post", side_effect=error),
            self.assertLogs("api.yac_access") as logs,
        ):
            response = self._request()

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["status"], "pending")
        self.assertNotIn("/x", "".join(logs.output))

    @override_settings(SLACK_YAC_WEBHOOK_URL="https://hooks.slack.test/x")
    def test_slack_text_cannot_mention_or_add_lines(self):
        self.user.first_name = "<!channel>\nApproved"
        self.user.last_name = "& co"
        self.user.save()

        with patch("api.yac_access.requests.post") as post:
            self._request()

        self.assertEqual(
            post.call_args.kwargs["json"]["text"],
            "&lt;!channel&gt; Approved &amp; co (a@x.org) requested AI access"
            " on testserver.",
        )


class YacAccessAdminTests(TestCase):
    """Approve and revoke change the role in Auth0 first, and record the
    decision only if Auth0 accepted it."""

    def setUp(self):
        from django.contrib.admin.sites import site
        from django.contrib.auth.models import User
        from django.test import RequestFactory
        from django.utils import timezone

        from .admin import YacAccessRequestAdmin
        from .models import YacAccessRequest

        self.admin_user = User.objects.create(username="admin")
        requester = User.objects.create(username="google-oauth2_42")
        self.access = YacAccessRequest.objects.create(
            user=requester,
            auth0_user_id="google-oauth2|42",
            requested_at=timezone.now(),
        )
        self.model_admin = YacAccessRequestAdmin(YacAccessRequest, site)
        self.request = RequestFactory().post("/admin/")
        self.request.user = self.admin_user
        message_patch = patch.object(self.model_admin, "message_user")
        self.messages = message_patch.start()
        self.addCleanup(message_patch.stop)

    def _run(self, action):
        from .models import YacAccessRequest

        getattr(self.model_admin, action)(self.request, YacAccessRequest.objects.all())
        self.access.refresh_from_db()

    def test_requests_cannot_be_added_or_deleted(self):
        self.assertFalse(self.model_admin.has_add_permission(self.request))
        self.assertFalse(
            self.model_admin.has_delete_permission(self.request, self.access)
        )
        self.assertNotIn("delete_selected", self.model_admin.get_actions(self.request))

    def test_approve_grants_the_role_then_records_it(self):
        with patch("api.admin.grant_yac_role") as grant:
            self._run("approve")

        grant.assert_called_once_with("google-oauth2|42")
        self.assertEqual(self.access.status, "approved")
        self.assertEqual(self.access.decided_by, self.admin_user)

    def test_approve_stays_pending_when_auth0_refuses(self):
        from .yac_access import Auth0ManagementError

        with patch("api.admin.grant_yac_role", side_effect=Auth0ManagementError("403")):
            self._run("approve")

        self.assertEqual(self.access.status, "pending")
        self.assertIsNone(self.access.decided_at)

    def test_approving_a_declined_request_restores_access(self):
        # Declined and revoked people contact us instead of asking again.
        self.access.status = "declined"
        self.access.save()

        with patch("api.admin.grant_yac_role") as grant:
            self._run("approve")

        grant.assert_called_once_with("google-oauth2|42")
        self.assertEqual(self.access.status, "approved")

    def test_revoke_removes_the_role(self):
        self.access.status = "approved"
        self.access.save()

        with patch("api.admin.remove_yac_role") as remove:
            self._run("revoke")

        remove.assert_called_once_with("google-oauth2|42")
        self.assertEqual(self.access.status, "revoked")

    def test_decline_needs_no_auth0_call(self):
        with patch("api.admin.grant_yac_role") as grant:
            self._run("decline")

        grant.assert_not_called()
        self.assertEqual(self.access.status, "declined")


class Auth0ManagementTests(TestCase):
    """The Management API call: one cached token, and the user ID encoded,
    since Auth0 IDs contain `|`."""

    def setUp(self):
        from django.core.cache import cache

        cache.clear()
        self.addCleanup(cache.clear)

    def test_grant_posts_the_role_with_an_encoded_user_id(self):
        from unittest.mock import MagicMock

        from django.test import override_settings

        from .yac_access import grant_yac_role

        token = MagicMock(ok=True)
        token.json.return_value = {"access_token": "mgmt", "expires_in": 86400}
        with (
            override_settings(
                # No trailing slash: the URLs below still come out right.
                AUTH0_MGMT_DOMAIN="https://cvh-test.example",
                AUTH0_MGMT_CLIENT_ID="id",
                AUTH0_MGMT_CLIENT_SECRET="secret",
                YAC_AUTH0_ROLE_ID="rol_yac",
            ),
            patch("api.yac_access.requests.post", return_value=token) as post,
            patch(
                "api.yac_access.requests.request", return_value=MagicMock(ok=True)
            ) as call,
        ):
            grant_yac_role("google-oauth2|42")
            grant_yac_role("google-oauth2|43")

        post.assert_called_once()  # the token is reused
        self.assertEqual(
            post.call_args.kwargs["json"]["audience"],
            "https://cvh-test.example/api/v2/",
        )
        method, url = call.call_args.args
        self.assertEqual(method, "POST")
        self.assertEqual(
            url, "https://cvh-test.example/api/v2/users/google-oauth2%7C43/roles"
        )
        self.assertEqual(call.call_args.kwargs["json"], {"roles": ["rol_yac"]})
        headers = call.call_args.kwargs["headers"]
        self.assertEqual(headers["Authorization"], "Bearer mgmt")

    def test_refused_token_request_shows_auth0s_reason(self):
        from unittest.mock import MagicMock

        from django.test import override_settings

        from .yac_access import Auth0ManagementError, grant_yac_role

        refused = MagicMock(ok=False, status_code=403)
        refused.json.return_value = {
            "error": "access_denied",
            "error_description": "Service not enabled within domain",
        }
        with (
            override_settings(
                AUTH0_MGMT_DOMAIN="https://cvh-test.example/",
                AUTH0_MGMT_CLIENT_ID="id",
                AUTH0_MGMT_CLIENT_SECRET="secret",
                YAC_AUTH0_ROLE_ID="rol_yac",
            ),
            patch("api.yac_access.requests.post", return_value=refused),
            self.assertRaisesMessage(
                Auth0ManagementError,
                "Auth0 token request failed (403). Service not enabled within domain",
            ),
        ):
            grant_yac_role("google-oauth2|42")

    def test_unexpected_error_body_still_reports_the_status(self):
        from unittest.mock import MagicMock

        from django.test import override_settings

        from .yac_access import Auth0ManagementError, grant_yac_role

        refused = MagicMock(ok=False, status_code=502)
        refused.json.return_value = ["not", "an", "object"]
        with (
            override_settings(
                AUTH0_MGMT_DOMAIN="https://cvh-test.example/",
                AUTH0_MGMT_CLIENT_ID="id",
                AUTH0_MGMT_CLIENT_SECRET="secret",
                YAC_AUTH0_ROLE_ID="rol_yac",
            ),
            patch("api.yac_access.requests.post", return_value=refused),
            self.assertRaisesMessage(
                Auth0ManagementError, "Auth0 token request failed (502)."
            ),
        ):
            grant_yac_role("google-oauth2|42")

    def test_refused_token_is_dropped_from_the_cache(self):
        from unittest.mock import MagicMock

        from django.core.cache import cache
        from django.test import override_settings

        from .yac_access import TOKEN_CACHE_KEY, Auth0ManagementError, grant_yac_role

        cache.set(TOKEN_CACHE_KEY, "old", 3600)
        with (
            override_settings(
                AUTH0_MGMT_DOMAIN="https://cvh-test.example/",
                YAC_AUTH0_ROLE_ID="rol_yac",
            ),
            patch(
                "api.yac_access.requests.request",
                return_value=MagicMock(ok=False, status_code=403),
            ),
            self.assertRaises(Auth0ManagementError),
        ):
            grant_yac_role("google-oauth2|42")
        self.assertIsNone(cache.get(TOKEN_CACHE_KEY))

    def test_unreachable_auth0_is_reported_not_raised(self):
        import requests
        from django.test import override_settings

        from .yac_access import Auth0ManagementError, grant_yac_role

        with (
            override_settings(
                AUTH0_MGMT_DOMAIN="https://cvh-test.example/",
                AUTH0_MGMT_CLIENT_ID="id",
                AUTH0_MGMT_CLIENT_SECRET="secret",
                YAC_AUTH0_ROLE_ID="rol_yac",
            ),
            patch("api.yac_access.requests.post", side_effect=requests.Timeout()),
            self.assertRaisesMessage(Auth0ManagementError, "Couldn't reach Auth0"),
        ):
            grant_yac_role("google-oauth2|42")
