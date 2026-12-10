import { useAuth0 } from "@auth0/auth0-react";
import Typography from "@mui/material/Typography";
import { FolderSimplePlus } from "@phosphor-icons/react";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useEffect } from "react";
import { isRequestFailure, SessionExpiredError } from "../api/client";
import ErrorPage, {
  AccessDeniedPage,
  ERROR_PAGE_BUTTON_SX,
  ServerErrorPage,
} from "../components/ErrorPage";
import LoadingFallback from "../components/LoadingFallback";
import useGetProjects, {
  useGetProject,
} from "../features/projects/api/useProjects";
import AddProjectButton from "../features/projects/components/AddProjectButton";
import VisualizationViewer from "../features/visualizations/components/VisualizationViewer";
import posthog from "../posthog";
import { CVH_DARK_GREY } from "../theme";

export const Route = createFileRoute("/project/{-$projectId}")({
  // The workspace is an app surface, not a page.
  staticData: { fullBleed: true, hideFooter: true },
  component: RouteComponent,
});

function RouteComponent() {
  const { projectId } = Route.useParams();
  const { isAuthenticated, isLoading } = useAuth0();
  const { data: projectsData, error: projectsError } = useGetProjects();
  const router = useRouter();

  if (isLoading) {
    return <LoadingFallback />;
  }

  if (!isAuthenticated) {
    return <AccessDeniedPage />;
  }

  if (projectId) {
    return <ProjectsPage projectId={projectId} />;
  }

  const firstProjectID = projectsData?.items?.[0]?.uuid;

  if (firstProjectID) {
    router.navigate({
      to: "/project/{-$projectId}",
      params: { projectId: firstProjectID },
    });
    return <LoadingFallback />;
  }

  if (projectsData) {
    return <NoWorkspacesPage />;
  }

  return projectsError ? <ServerErrorPage /> : <LoadingFallback />;
}

/** Shown when the user has left, or been removed from, every workspace. */
function NoWorkspacesPage() {
  return (
    <ErrorPage
      title="No Workspaces"
      icon={<FolderSimplePlus size={64} color={CVH_DARK_GREY} aria-hidden />}
      actions={
        <AddProjectButton
          buttonProps={{ variant: "contained", sx: ERROR_PAGE_BUTTON_SX }}
        />
      }
    >
      <Typography>
        You don't have any workspaces yet. Create one to add data sources and
        build visualizations, or ask a colleague to invite you to theirs.
      </Typography>
    </ErrorPage>
  );
}

function ProjectsPage({ projectId }: { projectId: string }) {
  const { error, data: project } = useGetProject(projectId);

  // Tag PostHog events with the current workspace so analytics can be
  // sliced per-workspace ("which workspaces publish most", "engagement
  // by workspace"). Overwrites the previous workspace context when the
  // user switches; resetting on unmount so events fired from non-
  // workspace routes (landing, tutorials) don't carry a stale tag.
  useEffect(() => {
    if (!project?.name) return;
    posthog.group("workspace", projectId, { name: project.name });
    return () => {
      posthog.resetGroups();
    };
  }, [projectId, project?.name]);

  // Data first: a failed background refetch keeps it, so keep the workspace.
  if (!project) {
    if (isRequestFailure(error)) {
      return <ServerErrorPage />;
    }
    // The API answers 404 for a workspace the user can't read.
    return error ? (
      <AccessDeniedPage
        sessionExpired={(error as unknown) instanceof SessionExpiredError}
      />
    ) : (
      <LoadingFallback />
    );
  }

  return (
    <VisualizationViewer
      projectId={projectId}
      permissions={project?.permissions ?? 0}
    />
  );
}
