import { type CfdbFile, firstCollectionWithField } from "@/api/cfdb";
import type { components } from "@/types/schema";

/**
 * Tags for files added from the Browse Library, read from their cfdb record
 * so a workspace of library files can be filtered by what they hold.
 */

export type LibraryTagKey =
  | "assay"
  | "biosample"
  | "output"
  | "target"
  | "experiment"
  | "lab";

export type DatasetTag = components["schemas"]["TagIn"];

// The order tags are sent in. Experiment and lab are off by default: the
// experiment mostly repeats the assay, and the lab rarely helps filtering.
export const LIBRARY_TAG_KEYS: ReadonlyArray<{
  key: LibraryTagKey;
  defaultOn: boolean;
}> = [
  { key: "assay", defaultOn: true },
  { key: "biosample", defaultOn: true },
  { key: "output", defaultOn: true },
  { key: "target", defaultOn: true },
  { key: "experiment", defaultOn: false },
  { key: "lab", defaultOn: false },
];

// The backend's tag values hold 255 characters, enough for cfdb's longest
// names; a longer one is cut rather than failing the whole add.
const MAX_TAG_LENGTH = 255;

function readLibraryValue(file: CfdbFile, key: LibraryTagKey) {
  switch (key) {
    case "assay":
      return file.assayType?.name;
    case "biosample":
      // A collection's biosamples say where its files came from; the
      // collection's own anatomy covers ones that list no biosamples. Only
      // the first is used: files with several are rare in cfdb.
      return (
        file.collections
          ?.flatMap((c) => c.biosamples ?? [])
          .find((b) => b.anatomy?.name?.trim())?.anatomy?.name ??
        file.collections
          ?.flatMap((c) => c.anatomy ?? [])
          .find((a) => a.name?.trim())?.name
      );
    case "output":
      return file.outputType;
    case "target":
      return firstCollectionWithField(file, "experimentTarget");
    case "experiment":
      return firstCollectionWithField(file, "experimentType");
    case "lab":
      return firstCollectionWithField(file, "lab");
  }
}

/** The file's value for a tag key, ready to send, or null if it has none. */
export function libraryTagValue(
  file: CfdbFile,
  key: LibraryTagKey,
): string | null {
  // Trimmed again after the cut, so a cut at a space doesn't make a tag that
  // differs from the same text only by a trailing space.
  const value = readLibraryValue(file, key)
    ?.trim()
    .slice(0, MAX_TAG_LENGTH)
    .trimEnd();
  return value || null;
}

/** The tags a library file is added with. */
export function fileTags(file: CfdbFile): DatasetTag[] {
  return LIBRARY_TAG_KEYS.filter(({ defaultOn }) => defaultOn).flatMap(
    ({ key }) => {
      const tag = libraryTagValue(file, key);
      return tag ? [{ key, tag }] : [];
    },
  );
}
