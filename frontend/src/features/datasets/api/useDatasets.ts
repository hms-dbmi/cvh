import { useQueryClient } from "@tanstack/react-query";
import useClient, { buildInvalidateGetQuery } from "@/api/client";
import { useSnackbarActions } from "@/components/Snackbar/useSnackbarStore";
import plural from "@/utils/plural";

const path = "/api/datasets";
const workspacePath = "/api/workspaces/{workspace_uuid}/datasets";

const invalidateGetQuery = buildInvalidateGetQuery([path, "/api/workspaces"]);

interface Page {
  count: number;
  items: Record<string, unknown>[];
}

function getNextPageParam(lastPage: Page, pages: Page[]) {
  const allItems = pages.flatMap((page) => page.items);
  if (lastPage.count <= allItems.length) {
    return undefined;
  }
  const pageLength = lastPage.items.length;
  const nextPageNumber = Math.floor(allItems.length / pageLength) + 1;
  return nextPageNumber;
}

function hasFilter(filter: Record<string, unknown>) {
  return Object.keys(filter).length > 0;
}
/**
 * Fetches paginated datasets for a specific project, optionally filtered by tags.
 *
 * @param {string} projectId - The ID of the project to fetch datasets for.
 * @param {Tag[]} tags - An array of tags to filter the datasets.
 * @returns {object} - A React Query infinite query hook for paginated datasets.
 */
function useGetPaginatedProjectDatasets({
  projectId,
  tags = [],
  assemblies,
  fileTypes,
  name,
  tool,
}: {
  projectId: string;
  tags?: string[];
  fileTypes?: string[];
  assemblies?: string[];
  name?: string;
  tool?: "gosling" | "vitessce";
}) {
  const tagsFilter = tags.length ? { tags } : {};
  const fileTypeFilter = fileTypes ? { file_type: fileTypes } : {};
  const assemblyFilter = assemblies ? { assembly: assemblies } : {};
  const nameFilter = name ? { name } : {};
  const toolFilter = tool ? { tool } : {};

  const queryOptions =
    hasFilter(tagsFilter) ||
    hasFilter(fileTypeFilter) ||
    hasFilter(assemblyFilter) ||
    hasFilter(nameFilter) ||
    hasFilter(toolFilter)
      ? {
          query: {
            ...tagsFilter,
            ...fileTypeFilter,
            ...assemblyFilter,
            ...nameFilter,
            ...toolFilter,
          },
        }
      : {};

  const client = useClient();
  return client.useInfiniteQuery(
    "get",
    workspacePath,
    {
      params: {
        path: { workspace_uuid: projectId },
        ...queryOptions,
      },
    },
    {
      pageParamName: "page",
      initialPageParam: 1,
      getNextPageParam: getNextPageParam,
    },
  );
}

function useCreateDataset() {
  const { toastSuccess, toastError } = useSnackbarActions();
  const queryClient = useQueryClient();
  const client = useClient();
  return client.useMutation("post", path, {
    onSuccess: () => {
      toastSuccess("Successfully created dataset.");
      queryClient.invalidateQueries({ predicate: invalidateGetQuery });
    },
    onError: () => {
      toastError("Failed to create dataset.");
    },
  });
}

// Adds many datasets in one request: one toast and one refresh, rather than
// one of each per file.
function useCreateDatasets() {
  const { toastSuccess, toastError } = useSnackbarActions();
  const queryClient = useQueryClient();
  const client = useClient();
  return client.useMutation("post", `${path}/bulk`, {
    onSuccess: ({ created, skipped }) => {
      const already = `${skipped.toLocaleString()} ${skipped === 1 ? "was" : "were"} already in the workspace.`;
      if (created === 0) {
        toastSuccess(`Nothing new to add: ${already}`);
        return;
      }
      toastSuccess(
        `Added ${plural(created, "dataset")}.${skipped > 0 ? ` ${already}` : ""}`,
      );
      queryClient.invalidateQueries({ predicate: invalidateGetQuery });
    },
    onError: () => {
      // No "try again": a retry can't fix missing access or a bad file.
      toastError("Failed to add datasets.");
    },
  });
}

function useUpdateDataset() {
  const { toastSuccess, toastError } = useSnackbarActions();
  const queryClient = useQueryClient();
  const client = useClient();
  return client.useMutation("put", `${path}/{dataset_uuid}`, {
    onSuccess: () => {
      toastSuccess("Successfully updated dataset.");
      queryClient.invalidateQueries({ predicate: invalidateGetQuery });
    },
    onError: () => {
      toastError("Failed to update dataset.");
    },
  });
}

function useGetDataset(datasetId: string) {
  const client = useClient();

  return client.useQuery("get", `${path}/{dataset_uuid}`, {
    params: {
      path: { dataset_uuid: datasetId },
    },
  });
}

function useDeleteDataset() {
  const { toastSuccess, toastError } = useSnackbarActions();
  const queryClient = useQueryClient();
  const client = useClient();
  return client.useMutation("delete", `${path}/{dataset_uuid}`, {
    onSuccess: () => {
      toastSuccess("Successfully removed data source.");
      queryClient.invalidateQueries({ predicate: invalidateGetQuery });
    },
    onError: () => {
      toastError("Failed to removed data source.");
    },
  });
}

function useTagDataset() {
  const queryClient = useQueryClient();
  const client = useClient();
  const { toastError } = useSnackbarActions();
  return client.useMutation("put", `${path}/{dataset_uuid}/tags`, {
    onSuccess: () =>
      queryClient.invalidateQueries({ predicate: invalidateGetQuery }),
    onError: () => toastError("Failed to save tags."),
  });
}

function useProcessDataset() {
  const { toastSuccess, toastError } = useSnackbarActions();
  const queryClient = useQueryClient();
  const client = useClient();
  return client.useMutation("post", `${path}/{dataset_uuid}/process`, {
    onSuccess: () => {
      toastSuccess("Processing started.");
      queryClient.invalidateQueries({ predicate: invalidateGetQuery });
    },
    onError: () => {
      toastError("Failed to start processing.");
    },
  });
}

function useUpdateProcessingStatus() {
  const queryClient = useQueryClient();
  const client = useClient();
  // The browser uses this to persist a polled outcome from cfdb. No toast —
  // the UI state machine already conveys the result; a toast here would
  // double up with the visible chip change.
  return client.useMutation("put", `${path}/{dataset_uuid}/processing-status`, {
    onSuccess: () => {
      queryClient.invalidateQueries({ predicate: invalidateGetQuery });
    },
  });
}

function useGetProjectDatasetFieldValues(
  workspace_uuid: string,
  field: "assembly" | "file_type",
) {
  const client = useClient();

  return client.useQuery("get", `${workspacePath}/fields`, {
    params: {
      path: { workspace_uuid },
      query: { field },
    },
  });
}

function useGetProjectDatasetTags(workspace_uuid: string) {
  const client = useClient();

  return client.useQuery("get", `${workspacePath}/tags`, {
    params: {
      path: { workspace_uuid },
    },
  });
}

export {
  useCreateDataset,
  useCreateDatasets,
  useDeleteDataset,
  useGetDataset,
  useGetPaginatedProjectDatasets,
  useGetProjectDatasetFieldValues,
  useGetProjectDatasetTags,
  useProcessDataset,
  useTagDataset,
  useUpdateDataset,
  useUpdateProcessingStatus,
};
