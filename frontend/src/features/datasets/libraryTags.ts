import {
  type CfdbFile,
  fetchCfdbFilesByLocalIds,
  firstCollectionWithField,
} from "@/api/cfdb";
import type { components } from "@/types/schema";

/**
 * Tags for files added from the Browse Library, read from their cfdb record
 * so a workspace of library files can be filtered by what they hold.
 */

// A tag title from the library catalog below, e.g. "species".
export type LibraryTagKey = string;

export type DatasetTag = components["schemas"]["TagIn"];

// The backend's tag values hold 255 characters, enough for cfdb's longest
// names; a longer one is cut rather than failing the whole add.
export const MAX_TAG_LENGTH = 255;
// And titles hold 50.
export const MAX_KEY_LENGTH = 50;

export type LibraryField = {
  // The tag title users see.
  key: LibraryTagKey;
  // Applied without the user doing anything.
  defaultOn: boolean;
  // What to ask cfdb for, under a file, to read the field. Fields without
  // it come with every file listing; the rest cost a request, so they're
  // fetched for the selected files only, once someone picks them.
  fields?: string;
  // The libraries (cfdb's DCC abbreviations) that fill in an on-demand
  // field; it isn't offered for others. None: offered for every library.
  dccs?: string[];
  read: (file: CfdbFile) => string | null | undefined;
};

const firstNamed = (names: (string | null | undefined)[] = []) =>
  names.find((name) => name?.trim());

/**
 * The cfdb fields files can be tagged with, in the order tags are sent and
 * shown. Experiment and lab are off by default: the experiment mostly repeats
 * the assay, and the lab rarely helps filtering. The on-demand ones were
 * picked by how well ENCODE and 4DN fill them in (cfdb, December 2026); one
 * that only one of them fills in names it in `dccs`.
 */
export const LIBRARY_FIELDS: ReadonlyArray<LibraryField> = [
  { key: "assay", defaultOn: true, read: (f) => f.assayType?.name },
  {
    key: "biosample",
    defaultOn: true,
    // A collection's biosamples say where its files came from; the
    // collection's own anatomy covers ones that list no biosamples. Only the
    // first is used: files with several are rare in cfdb.
    read: (f) =>
      firstNamed(
        f.collections
          ?.flatMap((c) => c.biosamples ?? [])
          .map((b) => b.anatomy?.name),
      ) ??
      firstNamed(
        f.collections?.flatMap((c) => c.anatomy ?? []).map((a) => a.name),
      ),
  },
  { key: "output", defaultOn: true, read: (f) => f.outputType },
  {
    key: "target",
    defaultOn: true,
    read: (f) => firstCollectionWithField(f, "experimentTarget"),
  },
  {
    key: "experiment",
    defaultOn: false,
    read: (f) => firstCollectionWithField(f, "experimentType"),
  },
  {
    key: "lab",
    defaultOn: false,
    read: (f) => firstCollectionWithField(f, "lab"),
  },
  {
    key: "species",
    defaultOn: false,
    fields:
      "collections { subjects { taxonomy { name } } biosamples { subjects { taxonomy { name } } } }",
    // The collection's subjects, else its biosamples'.
    read: (f) =>
      firstNamed(
        f.collections
          ?.flatMap((c) => [
            ...(c.subjects ?? []),
            ...(c.biosamples ?? []).flatMap((b) => b.subjects ?? []),
          ])
          .map((s) => s.taxonomy?.name),
      ),
  },
  {
    key: "analyte class",
    defaultOn: false,
    dccs: ["ENCODE"],
    fields: "collections { analyteClass }",
    read: (f) => firstCollectionWithField(f, "analyteClass"),
  },
  {
    key: "replicate",
    defaultOn: false,
    fields: "biologicalReplicates",
    // 4DN writes "1," for replicate 1.
    read: (f) => f.biologicalReplicates?.replace(/[\s,]+$/, ""),
  },
  {
    key: "data type",
    defaultOn: false,
    fields: "dataType { name }",
    read: (f) => f.dataType?.name,
  },
  {
    key: "assay info",
    defaultOn: false,
    dccs: ["4DN_DCIC"],
    fields: "assayInfo",
    read: (f) => f.assayInfo,
  },
  {
    key: "condition",
    defaultOn: false,
    dccs: ["4DN_DCIC"],
    fields: "condition",
    read: (f) => f.condition,
  },
  {
    key: "output detail",
    defaultOn: false,
    fields: "outputTypeDetail",
    read: (f) => f.outputTypeDetail,
  },
  {
    key: "genome annotation",
    defaultOn: false,
    dccs: ["ENCODE"],
    fields: "genomeAnnotation",
    read: (f) => f.genomeAnnotation,
  },
];

const fieldFor = (key: LibraryTagKey) =>
  LIBRARY_FIELDS.find((field) => field.key === key);

/** The on-demand fields the user can still pick for these files. */
export function pickableFields(
  files: CfdbFile[],
  edits: TagEdits,
): LibraryField[] {
  return LIBRARY_FIELDS.filter(
    (field) =>
      !!field.fields &&
      !edits.library[field.key] &&
      (!field.dccs ||
        files.some((file) => field.dccs?.includes(file.dcc.dccAbbreviation))),
  );
}

/**
 * The on-demand fields to fetch: picked ones that are on. One the user
 * turned off isn't fetched for newly selected files, nor at add time.
 */
export function pickedFields(edits: TagEdits): LibraryTagKey[] {
  return LIBRARY_FIELDS.filter(
    (field) => field.fields && edits.library[field.key]?.on,
  ).map((field) => field.key);
}

/** Whether a file's record still lacks some of these on-demand fields. */
export const needsFields = (file: CfdbFile, keys: LibraryTagKey[]) =>
  keys.some((key) => !file.fetchedFields?.includes(key));

/**
 * The files' records again with these on-demand fields, marked as fetched.
 * The records come back whole, so ask for every picked field each time.
 * Files cfdb no longer has keep their record, marked too, so they aren't
 * asked for again.
 */
export async function fetchLibraryFields(
  files: CfdbFile[],
  keys: LibraryTagKey[],
  signal?: AbortSignal,
): Promise<CfdbFile[]> {
  const extra = keys.map((key) => fieldFor(key)?.fields ?? "").join("\n");
  // Leniently: a record cfdb errors on just gets no value for the field, and
  // is marked fetched, rather than failing every file (and every add).
  const fetched = await fetchCfdbFilesByLocalIds(
    files.map((file) => file.localId),
    { extraFields: extra, signal, partial: true },
  );
  // The lookup isn't scoped to one library, and an ID is only unique within
  // one, so match on both.
  const id = (file: CfdbFile) => `${file.dcc.id}:${file.localId}`;
  const byId = new Map(fetched.map((file) => [id(file), file]));
  return files.map((file) => ({
    ...(byId.get(id(file)) ?? file),
    fetchedFields: keys,
  }));
}

/**
 * The selection with fetched records in place of the ones it had, leaving
 * out files unticked while they loaded.
 */
export function withFetched(
  selected: Map<string, CfdbFile>,
  fetched: CfdbFile[],
): Map<string, CfdbFile> {
  const next = new Map(selected);
  for (const file of fetched) {
    if (next.has(file.localId)) next.set(file.localId, file);
  }
  return next;
}

/**
 * The files with every picked field that's on, fetching it for files that
 * don't have it yet (e.g. selected while it was still loading).
 */
export async function withPickedFields(
  files: CfdbFile[],
  edits: TagEdits,
): Promise<CfdbFile[]> {
  const picked = pickedFields(edits);
  const missing = files.filter((file) => needsFields(file, picked));
  if (missing.length === 0) return files;
  const fetched = await fetchLibraryFields(missing, picked);
  const byId = new Map(fetched.map((file) => [file.localId, file]));
  return files.map((file) => byId.get(file.localId) ?? file);
}

/** The file's value for a tag key, ready to send, or null if it has none. */
export function libraryTagValue(
  file: CfdbFile,
  key: LibraryTagKey,
): string | null {
  // Trimmed again after the cut, so a cut at a space doesn't make a tag that
  // differs from the same text only by a trailing space.
  const value = fieldFor(key)
    ?.read(file)
    ?.trim()
    .slice(0, MAX_TAG_LENGTH)
    .trimEnd();
  return value || null;
}

/**
 * What the user changed before adding. Only changes are kept: values and
 * counts come from the selected files each time, so they follow the selection.
 */
// One library value: whether it's applied, and the tag it becomes.
export type TagValueEdit = { on: boolean; tag: string };
export type LibraryKeyEdit = {
  // The key's name, which the user can change ("biosample" → "cell line").
  key: string;
  on: boolean;
  // By the library's value. Two values renamed alike become one tag.
  values: Record<string, TagValueEdit>;
};
// A tag the user adds, applied to every selected file.
export type CustomTag = { key: string; tag: string; on: boolean };
export type TagEdits = {
  library: Partial<Record<LibraryTagKey, LibraryKeyEdit>>;
  custom: CustomTag[];
};

export const EMPTY_TAG_EDITS: TagEdits = { library: {}, custom: [] };

/** A library key with the user's changes, or its defaults. */
export function resolveLibraryKey(
  edits: TagEdits,
  key: LibraryTagKey,
): LibraryKeyEdit {
  // A key not in the catalog (an edit from an older catalog) is off.
  return (
    edits.library[key] ?? { key, on: !!fieldFor(key)?.defaultOn, values: {} }
  );
}

/**
 * The user's change to one library value, if any. Values come from cfdb, so
 * one could be "constructor"; only the edit's own entries count.
 */
export const valueEditFor = (
  edit: LibraryKeyEdit,
  value: string,
): TagValueEdit | undefined =>
  // biome-ignore lint/suspicious/noPrototypeBuiltins: Object.hasOwn is ES2022; the app's lib is ES2020.
  Object.prototype.hasOwnProperty.call(edit.values, value)
    ? edit.values[value]
    : undefined;

// The tag a file's value becomes, whether or not its key is applied.
function valueTag(
  file: CfdbFile,
  key: LibraryTagKey,
  edit: LibraryKeyEdit,
): string | null {
  const value = libraryTagValue(file, key);
  if (!value) return null;
  const valueEdit = valueEditFor(edit, value);
  if (valueEdit?.on === false) return null;
  return valueEdit?.tag.trim() || value;
}

/** The tag a file gets for a library key, or null if it gets none. */
export function resolvedLibraryTag(
  file: CfdbFile,
  key: LibraryTagKey,
  edits: TagEdits,
): string | null {
  const edit = resolveLibraryKey(edits, key);
  return edit.on ? valueTag(file, key, edit) : null;
}

/** The tags a library file is added with. */
export function fileTags(
  file: CfdbFile,
  edits: TagEdits = EMPTY_TAG_EDITS,
): DatasetTag[] {
  const tags = LIBRARY_FIELDS.flatMap(({ key }) => {
    const tag = resolvedLibraryTag(file, key, edits);
    const name = resolveLibraryKey(edits, key).key.trim();
    return tag && name ? [{ key: name, tag }] : [];
  });
  for (const custom of edits.custom) {
    const key = custom.key.trim();
    const tag = custom.tag.trim();
    if (custom.on && key && tag) tags.push({ key, tag });
  }
  // A renamed key can land on one already sent; send each pair once.
  return tags.filter(
    (t, i) => tags.findIndex((u) => u.key === t.key && u.tag === t.tag) === i,
  );
}

/** Each library value among the files and how many files have it. */
export function valueCounts(
  files: Iterable<CfdbFile>,
  key: LibraryTagKey,
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const file of files) {
    const value = libraryTagValue(file, key);
    if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return counts;
}

/**
 * A library key's edit once its editor is done. Values are kept per library
 * value, so values seen later keep their names. Without a reset, an unchanged
 * row is what undoes an earlier rename. A reset drops renames everywhere and
 * keeps values left out outside the editor's rows; of its rows, only those
 * changed since are kept, so an untouched reset stores `{}` like a new key.
 */
export function editAfterEditor(
  edit: LibraryKeyEdit,
  result: {
    key: string;
    rows: { source: string; tag: string; on: boolean }[];
    reset: boolean;
  },
): LibraryKeyEdit {
  const shown = new Set(result.rows.map((row) => row.source));
  const kept = result.reset
    ? Object.fromEntries(
        Object.entries(edit.values)
          .filter(([source, value]) => !value.on && !shown.has(source))
          .map(([source]) => [source, { on: false, tag: source }]),
      )
    : edit.values;
  const rows = result.rows
    .filter((row) => !result.reset || !row.on || row.tag.trim() !== row.source)
    .map((row) => [row.source, { on: row.on, tag: row.tag.trim() }]);
  return {
    key: result.key,
    on: edit.on,
    values: { ...kept, ...Object.fromEntries(rows) },
  };
}

/**
 * A library key turned on with its values among the files ticked again, for
 * a tag that would otherwise add nothing. Values left out on other files stay
 * left out.
 */
export function withValuesOn(
  files: Iterable<CfdbFile>,
  key: LibraryTagKey,
  edit: LibraryKeyEdit,
): LibraryKeyEdit {
  const values = { ...edit.values };
  for (const value of valueCounts(files, key).keys()) {
    const valueEdit = valueEditFor(edit, value);
    if (valueEdit) values[value] = { ...valueEdit, on: true };
  }
  return { ...edit, on: true, values };
}

/** How many different tags a library key gives the files, applied or not. */
export function distinctTagCount(
  files: Iterable<CfdbFile>,
  key: LibraryTagKey,
  edits: TagEdits,
): number {
  const edit = resolveLibraryKey(edits, key);
  const tags = new Set<string>();
  for (const file of files) {
    const tag = valueTag(file, key, edit);
    if (tag) tags.add(tag);
  }
  return tags.size;
}

export const normalizeKey = (key: string) => key.trim().toLowerCase();

// The title of each applied tag source (library key or custom tag) the files
// would be tagged under, leaving out one: a custom tag by its index, or a
// library key.
function appliedTitles(
  files: Iterable<CfdbFile>,
  edits: TagEdits,
  except?: number | LibraryTagKey,
): string[] {
  const list = [...files];
  const titles: string[] = [];
  for (const { key } of LIBRARY_FIELDS) {
    if (key !== except && list.some((f) => resolvedLibraryTag(f, key, edits))) {
      titles.push(resolveLibraryKey(edits, key).key.trim());
    }
  }
  edits.custom.forEach((custom, i) => {
    if (custom.on && i !== except && custom.tag.trim()) {
      titles.push(custom.key.trim());
    }
  });
  return titles.filter(Boolean);
}

/**
 * The keys the files would be tagged with, normalized, leaving out the tag
 * being edited (a custom tag's index, or a library key) so it doesn't clash
 * with itself.
 */
export function appliedKeys(
  files: Iterable<CfdbFile>,
  edits: TagEdits,
  except?: number | LibraryTagKey,
): Set<string> {
  return new Set(appliedTitles(files, edits, except).map(normalizeKey));
}

/** Titles that more than one applied tag uses, so files would get two. */
export function repeatedKeys(
  files: Iterable<CfdbFile>,
  edits: TagEdits,
): string[] {
  const seen = new Map<string, string>();
  const repeated = new Set<string>();
  for (const title of appliedTitles(files, edits)) {
    const key = normalizeKey(title);
    if (seen.has(key)) repeated.add(seen.get(key) as string);
    else seen.set(key, title);
  }
  return [...repeated];
}

// The most common value, the first seen on a tie.
function mostCommon(counts: Map<string, number>): string | undefined {
  let best: string | undefined;
  for (const [value, count] of counts) {
    if (best === undefined || count > (counts.get(best) ?? 0)) best = value;
  }
  return best;
}

/** A name for a selection, from its most common assay and biosample. */
export function suggestedSetTag(files: Iterable<CfdbFile>): string {
  const list = [...files];
  return [
    mostCommon(valueCounts(list, "biosample")),
    mostCommon(valueCounts(list, "assay")),
  ]
    .filter(Boolean)
    .join(" ")
    .slice(0, MAX_TAG_LENGTH);
}
