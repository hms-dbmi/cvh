import { useAuth0 } from "@auth0/auth0-react";
import { useQueryClient } from "@tanstack/react-query";
import useClient, {
  buildInvalidateGetQuery,
  type QueryOptions,
  retryRequestFailures,
} from "@/api/client";
import { useSnackbarActions } from "@/components/Snackbar/useSnackbarStore";

/*
function useProjects() {
    const url: string = `${import.meta.env.VITE_API_URL}/api/workspaces`

    const fetcher = useFetcherWithToken();

    const result = useQuery({
      queryKey: [url],
      queryFn: ({queryKey}) => fetcher({url: queryKey[0]}),
    })

    return result;

  }
*/

const path = "/api/workspaces";
const publicPath = "/api/public/workspaces";
const membersPath = "/api/workspaces/{workspace_uuid}/members";

const invalidateGetQuery = buildInvalidateGetQuery([
  path,
  publicPath,
  membersPath,
]);

function useGetProjects(options?: QueryOptions) {
  const client = useClient();
  const { isAuthenticated } = useAuth0();
  // Waits for a token: a request sent before login finishes would 401.
  return client.useQuery("get", path, options, {
    enabled: isAuthenticated,
    retry: retryRequestFailures,
  });
}

function useGetPublicProjects(options?: QueryOptions) {
  const client = useClient();
  return client.useQuery("get", publicPath, options);
}

function useCreateProject() {
  const queryClient = useQueryClient();
  const { toastError, toastSuccess } = useSnackbarActions();

  const client = useClient();
  return client.useMutation("post", path, {
    onSuccess: () => {
      toastSuccess("Successfully created workspace.");
      queryClient.invalidateQueries({ predicate: invalidateGetQuery });
    },
    onError: () => {
      toastError("Failed to create workspace.");
    },
  });
}

function useGetProject(projectId: string) {
  const client = useClient();
  const { isAuthenticated } = useAuth0();
  return client.useQuery(
    "get",
    "/api/workspaces/{workspace_uuid}",
    { params: { path: { workspace_uuid: projectId } } },
    // Set here, not per caller, as the header shares this query. It waits for
    // a token, since an early 401 isn't retried: a 404 (no access) won't heal.
    { enabled: isAuthenticated, retry: retryRequestFailures },
  );
}

// The members endpoint returns `{ code, detail }` for failures the inviter
// can act on.
function hasErrorCode(error: unknown, code: string) {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === code
  );
}

function useAddProjectMember() {
  const { toastError, toastSuccess } = useSnackbarActions();
  const queryClient = useQueryClient();
  const client = useClient();
  return client.useMutation("post", membersPath, {
    onSuccess: () => {
      toastSuccess("Successfully shared workspace.");

      queryClient.invalidateQueries({ predicate: invalidateGetQuery });
    },
    onError: (error, { body }) => {
      if (hasErrorCode(error, "user_not_found")) {
        toastError(`No account found for ${body.email}.`);
        return;
      }
      if (hasErrorCode(error, "already_member")) {
        toastError(`${body.email} is already a member of this workspace.`);
        return;
      }
      toastError("Failed to share workspace.");
    },
  });
}

function useUpdateProjectMember() {
  const { toastError, toastSuccess } = useSnackbarActions();
  const queryClient = useQueryClient();
  const client = useClient();
  return client.useMutation("put", membersPath, {
    onSuccess: () => {
      toastSuccess("Updated permissions.");
      queryClient.invalidateQueries({ predicate: invalidateGetQuery });
    },
    onError: () => {
      toastError("Failed to update permissions.");
    },
  });
}

function useRemoveProjectMember() {
  const { toastError, toastSuccess } = useSnackbarActions();
  const queryClient = useQueryClient();
  const client = useClient();
  return client.useMutation("delete", membersPath, {
    onSuccess: () => {
      toastSuccess("Removed workspace member.");
      queryClient.invalidateQueries({ predicate: invalidateGetQuery });
    },
    onError: () => {
      toastError("Failed to remove workspace member.");
    },
  });
}

function useDeleteProject() {
  const { toastError, toastSuccess } = useSnackbarActions();
  const queryClient = useQueryClient();
  const client = useClient();
  return client.useMutation("delete", "/api/workspaces/{workspace_uuid}", {
    onSuccess: (_data, { params }) => {
      toastSuccess("Deleted workspace.");
      // Skip the deleted workspace's own queries: refetching them only
      // 404s (with retries) while the page navigates away.
      const deleted = params.path.workspace_uuid;
      queryClient.invalidateQueries({
        predicate: (q) =>
          invalidateGetQuery(q) &&
          (q.queryKey[2] as { params?: { path?: { workspace_uuid?: string } } })
            ?.params?.path?.workspace_uuid !== deleted,
      });
    },
    onError: () => {
      toastError("Failed to delete workspace.");
    },
  });
}

function useUpdateProject() {
  const { toastError, toastSuccess } = useSnackbarActions();
  const queryClient = useQueryClient();
  const client = useClient();
  return client.useMutation("put", "/api/workspaces/{workspace_uuid}", {
    onSuccess: () => {
      toastSuccess("Updated workspace.");
      queryClient.invalidateQueries({ predicate: invalidateGetQuery });
    },
    onError: () => {
      toastError("Failed to update workspace.");
    },
  });
}

function useGetProjectMembers(projectId: string) {
  const client = useClient();
  return client.useQuery("get", membersPath, {
    params: {
      path: { workspace_uuid: projectId },
    },
  });
}

export {
  hasErrorCode,
  useAddProjectMember,
  useCreateProject,
  useDeleteProject,
  useGetProject,
  useGetProjectMembers,
  useGetPublicProjects,
  useRemoveProjectMember,
  useUpdateProject,
  useUpdateProjectMember,
};
export default useGetProjects;
