import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import type { DccType, DistinctFieldType } from "../../cfdb-types";
import { SUPPORTED_DCCS } from "../features/datasets/dccs";

const CFDB_API_URL = import.meta.env.VITE_CFDB_API_URL;

const DISTINCT_DCC_NAMES_QUERY = `{
  distinctValues(fields: ["dcc.dcc_name"]) {
    field
    values
  }
}`;

// cfdb wrapped the `files(...)` return in a `FileList { totalCount, items }`
// object in a recent breaking change. We try the new shape first, and if
// the deployed cfdb rejects it (schema error), we fall back to the pre-
// FileList shape below. `_OLD` variants can be removed once every cfdb
// deployment we hit has migrated.
const DCC_DETAILS_QUERY_NEW = `query DccDetails($input: [FileMetadataInput!]) {
  files(input: $input, pageSize: 1) {
    items {
      dcc {
        id
        dccName
        dccDescription
        dccAbbreviation
        dccUrl
      }
    }
  }
}`;

const DCC_DETAILS_QUERY_OLD = `query DccDetails($input: [FileMetadataInput!]) {
  files(input: $input, pageSize: 1) {
    dcc {
      id
      dccName
      dccDescription
      dccAbbreviation
      dccUrl
    }
  }
}`;

async function fetchGraphQL(
  query: string,
  variables?: Record<string, unknown>,
  // Throw on any GraphQL error, even alongside partial data.
  strict = false,
  signal?: AbortSignal,
) {
  const res = await fetch(`${CFDB_API_URL}/metadata`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
    signal,
  });

  if (!res.ok) {
    throw new Error(`CFDB API error: ${res.status}`);
  }

  const json = await res.json();

  // GraphQL can return partial data alongside errors. Only throw if there's
  // no data at all, unless the caller needs every row it asked for.
  if (json.errors?.length && (strict || !json.data)) {
    throw new Error(json.errors[0].message);
  }

  return json.data;
}

/**
 * Read the `files(...)` payload from either shape.
 * New: `{ files: { items: [...] } }` (post FileList refactor).
 * Old: `{ files: [...] }` (pre-refactor).
 * Callers pass whichever query variant returned, and this normalizes
 * the extraction so downstream parsing doesn't have to branch.
 */
function readFilesItems<T = unknown>(data: unknown): T[] {
  const files = (data as { files?: unknown } | null | undefined)?.files;
  if (!files) return [];
  if (Array.isArray(files)) return files as T[];
  const items = (files as { items?: unknown }).items;
  return Array.isArray(items) ? (items as T[]) : [];
}

/**
 * Run a `files(...)` query with graceful fallback across the FileList
 * refactor. Sends the new-shape query first; on any error (schema
 * mismatch, network, etc.) retries with the old-shape query. Both
 * responses normalize through `readFilesItems`.
 */
async function fetchFilesWithFallback<T = unknown>(
  queryNew: string,
  queryOld: string,
  variables: Record<string, unknown>,
  strict = false,
): Promise<T[]> {
  try {
    const data = await fetchGraphQL(queryNew, variables, strict);
    return readFilesItems<T>(data);
  } catch {
    const data = await fetchGraphQL(queryOld, variables, strict);
    return readFilesItems<T>(data);
  }
}

async function fetchDccs(): Promise<DccType[]> {
  const data = await fetchGraphQL(DISTINCT_DCC_NAMES_QUERY);

  const distinctFields: DistinctFieldType[] = data?.distinctValues ?? [];
  const dccNames =
    (distinctFields.find((f) => f.field === "dcc.dcc_name")
      ?.values as string[]) ?? [];

  const dccs = await Promise.all(
    dccNames.map(async (name) => {
      try {
        const items = await fetchFilesWithFallback<{ dcc?: DccType }>(
          DCC_DETAILS_QUERY_NEW,
          DCC_DETAILS_QUERY_OLD,
          { input: [{ dcc: [{ dccName: [name] }] }] },
        );
        return (items[0]?.dcc ?? null) as DccType | null;
      } catch {
        // Some DCCs have malformed data; skip them
        return null;
      }
    }),
  );

  return dccs.filter((d): d is DccType => d !== null);
}

export function useCfdbDccs() {
  return useQuery({
    queryKey: ["cfdb", "dccs"],
    queryFn: fetchDccs,
    staleTime: 1000 * 60 * 10, // 10 minutes
  });
}

// The file fields every file listing asks for. Fetching extra library fields
// for tags appends to them (GraphQL merges a field selected twice, such as a
// second `collections { … }`).
const FILE_FIELDS = `localId
filename
accessionId
accessUrl
persistentId
genomeAssembly
outputType
fileFormat {
  id
  name
}
assayType {
  id
  name
}
collections {
  localId
  accessionId
  name
  abbreviation
  description
  experimentTarget
  experimentType
  lab
  anatomy {
    name
  }
  biosamples {
    anatomy {
      name
    }
  }
  persistentId
}
dcc {
  id
  dccName
  dccAbbreviation
}`;

// Only the FileList shape: every cfdb CVH talks to (dev and prod) serves it,
// and the tag fields asked for don't exist on cfdbs older than that.
function dccFilesQuery(fields: string) {
  return `query DccFiles($input: [FileMetadataInput!], $page: Int, $pageSize: Int) {
  files(input: $input, page: $page, pageSize: $pageSize) {
    totalCount
    items {
${fields}
    }
  }
}`;
}

const DCC_FILES_QUERY = dccFilesQuery(FILE_FIELDS);

// cfdb caps `pageSize` at 500 (returns a schema error otherwise) and
// exposes `page` (0-indexed) for pagination. Some DCCs are much larger
// than one page — ENCODE alone is ~230k files — so the Browse Library
// pages through them via `useCfdbDccFiles` (infinite query) rather than
// asking for a single mega-page.
const DCC_FILES_PAGE_SIZE = 500;

type CfdbSubject = { taxonomy?: { name: string } | null };

export type CfdbCollection = {
  localId: string;
  accessionId?: string | null;
  name: string;
  abbreviation?: string | null;
  description?: string | null;
  experimentTarget?: string | null;
  experimentType?: string | null;
  lab?: string | null;
  anatomy?: { name: string }[] | null;
  biosamples?:
    | {
        anatomy?: { name: string } | null;
        subjects?: CfdbSubject[] | null;
      }[]
    | null;
  // Fetched on demand, for tags.
  analyteClass?: string | null;
  subjects?: CfdbSubject[] | null;
  // Resolvable URL to the collection's landing page on the DCC (e.g.
  // `https://www.encodeproject.org/experiments/ENCSR066LZB/`).
  persistentId?: string | null;
};

export type CfdbFile = {
  localId: string;
  filename: string;
  accessionId?: string | null;
  accessUrl?: string | null;
  // Resolvable URL pointing at the file's landing page on the DCC's own
  // portal (e.g. `https://www.encodeproject.org/files/ENCFF684QMZ/`).
  // Populated by cfdb across all DCCs we've observed.
  persistentId?: string | null;
  genomeAssembly?: string | null;
  // What the file holds, e.g. "plus strand signal of all reads".
  outputType?: string | null;
  fileFormat?: { id: string; name: string } | null;
  assayType?: { id: string; name: string } | null;
  collections?: CfdbCollection[] | null;
  dcc: { id: string; dccName: string; dccAbbreviation: string };
  // Fetched on demand, for tags.
  dataType?: { name: string } | null;
  outputTypeDetail?: string | null;
  biologicalReplicates?: string | null;
  assayInfo?: string | null;
  condition?: string | null;
  genomeAnnotation?: string | null;
  // Not from cfdb: the tag fields fetched into this record so far, so a file
  // selected later is known to still need them.
  fetchedFields?: string[];
};

/**
 * Files in cfdb can belong to multiple collections but the catalog UI
 * displays a single value per column. Per the Public Data Catalogue
 * spec, we surface the first collection whose target field is populated
 * — otherwise we'd render blanks when the primary collection lacks a
 * value another sibling collection does have.
 */
export function firstCollectionWithField<K extends keyof CfdbCollection>(
  file: CfdbFile,
  key: K,
): CfdbCollection[K] | null {
  const value = file.collections?.find((c) => {
    const v = c[key];
    return typeof v === "string" && v.trim().length > 0;
  })?.[key];
  return value ?? null;
}

/**
 * The DCC-facing accession for a file. Prefers cfdb's dedicated
 * `accessionId` field; falls back to parsing the last path segment of
 * `persistentId` (still populated for older cfdb responses that pre-date
 * the `accessionId` rollout), then finally to `localId`.
 */
export function getFileAccession(file: CfdbFile): string {
  if (file.accessionId) return file.accessionId;
  if (file.persistentId) {
    try {
      const path = new URL(file.persistentId).pathname.replace(/\/+$/, "");
      const last = path.split("/").filter(Boolean).pop();
      if (last) return last;
    } catch {
      // Malformed URL — fall through to localId.
    }
  }
  return file.localId;
}

/**
 * Short human-facing DCC name for UI labels ("4DN", "ENCODE"). Prefers
 * `dccAbbreviation`, stripping the common "_DCIC" suffix so "4DN_DCIC"
 * reads as "4DN". Falls back to the long `dccName` if no abbreviation.
 */
export function getDccShortName(dcc: {
  dccAbbreviation?: string | null;
  dccName: string;
}): string {
  const abbrev = (dcc.dccAbbreviation ?? "").replace(/_DCIC$/i, "");
  return abbrev || dcc.dccName;
}

/**
 * Sample file/experiment accession IDs for a DCC, used to hint the
 * expected format in the Quick Dataset ID Lookup placeholder. Returns
 * `null` for DCCs we haven't catalogued yet — callers should fall back
 * to a generic placeholder in that case.
 */
export function getDccAccessionExample(dcc: {
  dccAbbreviation?: string | null;
  dccName: string;
}): { file: string; collection: string } | null {
  const short = getDccShortName(dcc).toUpperCase();
  if (short === "ENCODE") {
    return { file: "ENCFF525XQX", collection: "ENCSR918ZSJ" };
  }
  if (short === "4DN") {
    return { file: "4DNFIILS2P5P", collection: "4DNEXYB8YD4K" };
  }
  return null;
}

/**
 * CFDB GraphQL returns DCC abbreviations in a different form than what
 * the `/data/{dcc}/...` REST endpoint accepts (e.g. GraphQL `4DN_DCIC`
 * → URL `4dn`). Maintain an explicit mapping rather than guessing —
 * add new DCCs here as the UI exposes them.
 */
const CFDB_DCC_URL_SLUG: Record<string, string> = {
  "4DN_DCIC": "4dn",
  ENCODE: "encode",
};

/**
 * The DCC slug used by CFDB's REST endpoints — `4DN_DCIC` → `4dn`, etc.
 * Sent to the CVH backend as `cfdb_dcc` so that backend `source_url`
 * derivation matches what the browser would have generated.
 */
export function getCfdbDccSlug(file: CfdbFile): string {
  return getDccSlug(file.dcc);
}

/** The slug for a DCC itself: `4DN_DCIC` → `4dn`, `ENCODE` → `encode`. */
export function getDccSlug(dcc: { dccAbbreviation: string }): string {
  return (
    CFDB_DCC_URL_SLUG[dcc.dccAbbreviation] ?? dcc.dccAbbreviation.toLowerCase()
  );
}

/**
 * URL for fetching a CFDB file's bytes. Points at CFDB's
 * `/data/{dcc}/{local_id}` REST endpoint, with the DCC segment mapped
 * via `CFDB_DCC_URL_SLUG`.
 */
export function buildCfdbFileSourceUrl(file: CfdbFile): string {
  const dccSlug = getCfdbDccSlug(file);
  return `${CFDB_API_URL}/data/${encodeURIComponent(dccSlug)}/${encodeURIComponent(file.localId)}`;
}

/** Maps CFDB file format IDs to Gosling file_type values. */
export const CFDB_TO_GOSLING_FILE_TYPE: Record<string, string> = {
  "format:2572": "bam",
  "format:2573": "sam",
  "format:3003": "bed",
  "format:3004": "bigbed",
  "format:3006": "bigwig",
  "format:3016": "vcf",
  "format:1975": "gff3",
  "format:1939": "gff",
  "format:2306": "gtf",
  "format:3475": "csv",
};

/**
 * Gosling file_types that map cleanly to a "ready" GoslingDesigner
 * dataset (usable as-is, no server-side processing). Browse Library
 * sends these straight to the existing dataset-create endpoint.
 */
export const BROWSE_LIBRARY_READY_TYPES = [
  "bigwig",
  "vector",
  "cooler",
] as const;

export type BrowseLibraryReadyType =
  (typeof BROWSE_LIBRARY_READY_TYPES)[number];

export function isBrowseLibraryReadyType(
  value: string,
): value is BrowseLibraryReadyType {
  return (BROWSE_LIBRARY_READY_TYPES as readonly string[]).includes(value);
}

/**
 * Gosling file_types that require server-side processing via cfdb.
 * Browse Library passes `cfdb_dcc` + `cfdb_id` to the backend; the
 * backend derives `source_url`, the `Dataset.save()` hook flags the
 * row as `processing_status = "needed"`, and the user later triggers
 * processing manually.
 */
export const BROWSE_LIBRARY_PROCESSABLE_TYPES = [
  "bam",
  "sam",
  "vcf",
  "gff",
  "gff3",
  "gtf",
  "bed",
  "broadpeak",
  "narrowpeak",
  "bigbed",
] as const;

/**
 * Maps each cfdb-catalog file_type to the file_type Gosling actually
 * consumes once cfdb has finished processing. See the cfdb README's
 * processor table for the underlying conversions.
 *
 * The cfdb URL (`/data/{dcc}/{id}`) still references the *input* file —
 * cfdb's input→output translation is opaque to CVH — so this map only
 * affects what we persist in the Dataset row's `file_type` (i.e. what
 * Gosling reads).
 */
export const CFDB_PROCESSED_FILE_TYPE: Record<string, string> = {
  // Identity entries: cfdb only indexes these, doesn't rewrite the format.
  bam: "bam",
  vcf: "vcf",
  gff: "gff",
  bed: "bed",
  // SAM → BAM (cfdb converts SAM→BAM during indexing).
  sam: "bam",
  // GFF3 / GTF both end up as bgzipped GFF3, which the existing
  // GoslingDesignerIndex schema accepts as "gff".
  gff3: "gff",
  gtf: "gff",
  // BED-family formats all end up as bgzipped BED.
  broadpeak: "bed",
  narrowpeak: "bed",
  bigbed: "bed",
};

export type BrowseLibraryProcessableType =
  (typeof BROWSE_LIBRARY_PROCESSABLE_TYPES)[number];

export function isBrowseLibraryProcessableType(
  value: string,
): value is BrowseLibraryProcessableType {
  return (BROWSE_LIBRARY_PROCESSABLE_TYPES as readonly string[]).includes(
    value,
  );
}

/**
 * Whether a CFDB file's format maps to a Browse-Library-supported
 * Gosling file_type (ready or processable). Used to disable selection
 * on rows that would otherwise be skipped during dataset creation.
 */
export function isCfdbFileSupported(file: CfdbFile): boolean {
  const goslingType =
    file.fileFormat?.id && CFDB_TO_GOSLING_FILE_TYPE[file.fileFormat.id];
  if (!goslingType) return false;
  if (isBrowseLibraryReadyType(goslingType)) return true;
  // Processing runs on cfdb for the libraries the backend accepts; a file
  // from any other would fail the whole add.
  return (
    isBrowseLibraryProcessableType(goslingType) &&
    (SUPPORTED_DCCS as readonly string[]).includes(getCfdbDccSlug(file))
  );
}

export type CfdbFileFilters = {
  assemblies?: string[];
  fileFormatNames?: string[];
  search?: string;
};

function buildFileInput(
  dccName: string,
  filters?: CfdbFileFilters,
): Record<string, unknown>[] {
  const input: Record<string, unknown> = {
    dcc: [{ dccName: [dccName] }],
  };
  if (filters?.assemblies?.length) {
    input.genomeAssembly = filters.assemblies;
  }
  if (filters?.fileFormatNames?.length) {
    input.fileFormat = filters.fileFormatNames.map((name) => ({
      name: [name],
    }));
  }
  if (filters?.search) {
    input.filename = [filters.search];
  }
  return [input];
}

export type CfdbDccFilesPage = {
  items: CfdbFile[];
  // From the FileList wrapper. Without it (a bare list), a short final page
  // stops the paging.
  totalCount: number | null;
};

async function fetchDccFilesPage(
  dccName: string,
  filters: CfdbFileFilters | undefined,
  page: number,
): Promise<CfdbDccFilesPage> {
  const variables = {
    input: buildFileInput(dccName, filters),
    page,
    pageSize: DCC_FILES_PAGE_SIZE,
  };
  try {
    const data = await fetchGraphQL(DCC_FILES_QUERY, variables);
    const totalCount = (
      data as { files?: { totalCount?: unknown } } | null | undefined
    )?.files?.totalCount;
    return {
      items: readFilesItems<CfdbFile>(data),
      totalCount: typeof totalCount === "number" ? totalCount : null,
    };
  } catch {
    // Some DCCs have malformed data that causes server-side validation errors.
    return { items: [], totalCount: null };
  }
}

/**
 * Fetch CFDB files by `localId`, throwing if cfdb can't be reached so the
 * caller can say so. Explore lists the files its chat matched with it, and
 * tags fetch more fields for the selected files with `extraFields`.
 */
export async function fetchCfdbFilesByLocalIds(
  localIds: string[],
  {
    extraFields = "",
    signal,
    // Accept files that came back with errors on some fields (those fields
    // are null), rather than failing every file.
    partial = false,
  }: { extraFields?: string; signal?: AbortSignal; partial?: boolean } = {},
): Promise<CfdbFile[]> {
  const query = dccFilesQuery(`${FILE_FIELDS}\n${extraFields}`);
  // cfdb returns at most one page per request, so ask a page of IDs at a time.
  const batches: string[][] = [];
  for (let i = 0; i < localIds.length; i += DCC_FILES_PAGE_SIZE) {
    batches.push(localIds.slice(i, i + DCC_FILES_PAGE_SIZE));
  }
  const pages = await Promise.all(
    batches.map((ids) =>
      fetchGraphQL(
        query,
        { input: [{ localId: ids }], pageSize: DCC_FILES_PAGE_SIZE },
        // Otherwise a partial answer would look like files missing from the
        // library.
        !partial,
        signal,
      ).then((data) => readFilesItems<CfdbFile>(data)),
    ),
  );
  return pages.flat();
}

/**
 * Server-side exact-match lookup for the Browse Library's Quick Dataset
 * ID Lookup input. Sends two ORed input entries so the same query hits
 * whether the user pastes a file accession (matches `accessionId`, e.g.
 * `ENCFF525XQX`) or a collection accession (matches any file whose
 * `collections[].accessionId` equals the query, e.g. `ENCSR918ZSJ`).
 * Scoped to the DCC the user is currently browsing.
 *
 * Required because the DCC file listing is now capped at 500 items by
 * cfdb (see `DCC_FILES_PAGE_SIZE`), so client-side filtering against
 * that list can't find IDs outside the first page.
 */
async function fetchCfdbFileLookup(
  dccName: string,
  query: string,
): Promise<CfdbFile[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const dccFilter = { dccName: [dccName] };
  const input = [
    { dcc: [dccFilter], accessionId: [trimmed] },
    { dcc: [dccFilter], collections: [{ accessionId: [trimmed] }] },
  ];
  try {
    return readFilesItems<CfdbFile>(
      await fetchGraphQL(DCC_FILES_QUERY, {
        input,
        pageSize: DCC_FILES_PAGE_SIZE,
      }),
    );
  } catch {
    return [];
  }
}

export function useCfdbFileLookup(dccName: string | undefined, query: string) {
  const trimmed = query.trim();
  return useQuery({
    queryKey: ["cfdb", "file-lookup", dccName, trimmed],
    queryFn: () => fetchCfdbFileLookup(dccName!, trimmed),
    // Skip while the input is empty — no need to fetch, and the caller
    // falls back to the paginated DCC listing in that case.
    enabled: !!dccName && trimmed.length > 0,
    staleTime: 1000 * 60 * 10,
  });
}

/**
 * Infinite query over a DCC's file list. Pages through cfdb's `files`
 * query 500 rows at a time (the enforced `pageSize` cap); the Browse
 * Library scrolls into new pages as the user reaches the bottom of the
 * virtualized table.
 *
 * `getNextPageParam` stops paging when either the last page returned
 * fewer rows than `DCC_FILES_PAGE_SIZE` (definitive end-of-list) or —
 * when the new-shape response includes `totalCount` — the accumulated
 * item count reaches the total. The two-signal approach lets us keep
 * working against older cfdb deployments that don't populate
 * `totalCount`.
 */
export function useCfdbDccFiles(
  dccName: string | undefined,
  filters?: CfdbFileFilters,
) {
  return useInfiniteQuery({
    queryKey: ["cfdb", "dcc-files", dccName, filters],
    queryFn: ({ pageParam }) => fetchDccFilesPage(dccName!, filters, pageParam),
    initialPageParam: 0,
    getNextPageParam: (lastPage, allPages) => {
      if (lastPage.items.length < DCC_FILES_PAGE_SIZE) return undefined;
      if (lastPage.totalCount != null) {
        const loaded = allPages.reduce((n, p) => n + p.items.length, 0);
        if (loaded >= lastPage.totalCount) return undefined;
      }
      return allPages.length;
    },
    enabled: !!dccName,
    staleTime: 1000 * 60 * 10,
  });
}

const DISTINCT_VALUES_QUERY = `query DistinctValues($fields: [String!]!, $input: [FileMetadataInput!]) {
  distinctValues(fields: $fields, input: $input) {
    field
    values
  }
}`;

async function fetchDistinctValues(
  dccName: string,
  field: string,
): Promise<DistinctFieldType | null> {
  try {
    const data = await fetchGraphQL(DISTINCT_VALUES_QUERY, {
      fields: [field],
      input: [{ dcc: [{ dccName: [dccName] }] }],
    });
    const fields: DistinctFieldType[] = data?.distinctValues ?? [];
    return fields.find((f) => f.field === field) ?? null;
  } catch {
    return null;
  }
}

export function useCfdbDccAssemblies(dccName: string | undefined) {
  return useQuery({
    queryKey: ["cfdb", "dcc-assemblies", dccName],
    queryFn: async () => {
      const result = await fetchDistinctValues(dccName!, "genome_assembly");
      return (result?.values as string[]) ?? [];
    },
    enabled: !!dccName,
    staleTime: 1000 * 60 * 10,
  });
}

/**
 * Snapshot of a cfdb processing job. Mirrors the shape documented in
 * cfdb's README for `GET /jobs/{id}`. We only consume the fields that
 * drive UI state transitions; cfdb may return more (progress, stage
 * names, etc.) but they are ignored here.
 */
export type CfdbJobStatus =
  | "pending"
  | "running"
  | "completed"
  | "failed"
  | "superseded";

export type CfdbJob = {
  status: CfdbJobStatus;
  progress?: number | null;
  error?: string | null;
  superseded_by?: string | null;
};

function isTerminalJob(job: CfdbJob): boolean {
  return job.status === "completed" || job.status === "failed";
}

async function fetchCfdbJob(jobId: string): Promise<CfdbJob> {
  const res = await fetch(`${CFDB_API_URL}/jobs/${encodeURIComponent(jobId)}`);
  if (!res.ok) {
    throw new Error(`CFDB job lookup failed: ${res.status}`);
  }
  return res.json();
}

/**
 * cfdb processing jobs typically take 20+ minutes; sub-minute polling
 * just burns network. Refetch every minute while in flight; mount /
 * tab-focus also triggers an immediate fetch via React Query's defaults,
 * so the user sees current state on page load without waiting a full
 * interval.
 */
const CFDB_JOB_POLL_INTERVAL_MS = 60 * 1000;

/**
 * Poll a cfdb processing job. The query auto-stops once the job reaches
 * a terminal state (complete or failed). Caller is responsible for
 * persisting the terminal state back to CVH via `useUpdateProcessingStatus`.
 *
 * Pass `enabled: false` when no job is in flight (status !== "started").
 */
export function useCfdbJob(
  jobId: string | null | undefined,
  options?: { enabled?: boolean },
) {
  const enabled = (options?.enabled ?? true) && Boolean(jobId);
  return useQuery({
    queryKey: ["cfdb", "job", jobId],
    queryFn: () => fetchCfdbJob(jobId as string),
    enabled,
    refetchInterval: (query) => {
      const data = query.state.data as CfdbJob | undefined;
      // Stop polling once we have a terminal state.
      if (data && isTerminalJob(data)) return false;
      return CFDB_JOB_POLL_INTERVAL_MS;
    },
    // staleTime: 0 so React Query always considers the data stale and
    // refetches on mount / tab focus / window reconnect. Combined with
    // the 2-minute interval, the user sees fresh status without waiting
    // for a full poll cycle when they open the page.
    staleTime: 0,
  });
}

export function useCfdbDccFileFormats(dccName: string | undefined) {
  return useQuery({
    queryKey: ["cfdb", "dcc-file-formats", dccName],
    queryFn: async () => {
      const result = await fetchDistinctValues(dccName!, "file_format.name");
      return (result?.values as string[]) ?? [];
    },
    enabled: !!dccName,
    staleTime: 1000 * 60 * 10,
  });
}
