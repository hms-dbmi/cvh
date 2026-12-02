import Checkbox from "@mui/material/Checkbox";
import Stack from "@mui/material/Stack";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import TableSortLabel from "@mui/material/TableSortLabel";
import Typography from "@mui/material/Typography";
import { LinkSimple } from "@phosphor-icons/react";
import { memo, useLayoutEffect, useRef, useState } from "react";
import {
  type CfdbFile,
  firstCollectionWithField,
  getFileAccession,
} from "../../../api/cfdb";
import TagChip from "../../../components/TagChip";
import {
  type LibraryTagKey,
  libraryTagValue,
  resolvedLibraryTag,
  type TagEdits,
} from "../libraryTags";

// Most files one add to a workspace may hold, in Browse and Explore alike:
// enough for a study, few enough to review and keep a workspace usable.
export const MAX_ADD_FILES = 100;

// The files picked to add, by ID. The records come along so the selection
// can be tagged and added without asking cfdb for them again.
export type SelectedFiles = Map<string, CfdbFile>;

/**
 * The header checkbox acts on the rows in view. With every row in view
 * ticked, or no room left under the limit, it unticks them; otherwise it
 * ticks them up to the limit, keeping earlier picks (including ones hidden
 * by a filter). `leftOut` counts rows in view that didn't fit.
 */
export function toggleAllInView<T>(
  selected: Map<string, T>,
  inView: [string, T][],
  max = MAX_ADD_FILES,
): { next: Map<string, T>; leftOut: number } {
  const next = new Map(selected);
  const allTicked =
    inView.length > 0 && inView.every(([id]) => selected.has(id));
  if (allTicked || selected.size >= max) {
    for (const [id] of inView) next.delete(id);
    // At the limit with none in view ticked, say why nothing was added.
    const noneTicked = !inView.some(([id]) => selected.has(id));
    return { next, leftOut: noneTicked ? inView.length : 0 };
  }
  let leftOut = 0;
  for (const [id, item] of inView) {
    if (next.has(id)) continue;
    if (next.size < max) next.set(id, item);
    else leftOut += 1;
  }
  return { next, leftOut };
}

// The columns a file list can be sorted by, reading what their cells show.
// Tag columns sort by the library's value, not the user's edits to it, so
// ticking a row or renaming a tag doesn't move rows.
type SortKey = "name" | "type" | LibraryTagKey | "assembly" | "collections";
export type Sort = { key: SortKey; dir: "asc" | "desc" };

const SORT_VALUE: Record<SortKey, (file: CfdbFile) => string | null> = {
  name: (f) => f.filename,
  type: (f) => f.fileFormat?.name ?? null,
  assay: (f) => libraryTagValue(f, "assay"),
  biosample: (f) => libraryTagValue(f, "biosample"),
  output: (f) => libraryTagValue(f, "output"),
  target: (f) => libraryTagValue(f, "target"),
  assembly: (f) => f.genomeAssembly ?? null,
  collections: (f) =>
    f.collections
      ?.map((c) => c.abbreviation || c.name || c.localId)
      .join(", ") ?? null,
};

/** The files in `sort` order, files without a value last either way. */
export function sortFiles(files: CfdbFile[], sort: Sort | null): CfdbFile[] {
  if (!sort) return files;
  const value = SORT_VALUE[sort.key];
  const dir = sort.dir === "asc" ? 1 : -1;
  return [...files].sort((a, b) => {
    const va = value(a) || null;
    const vb = value(b) || null;
    if (va === vb) return 0;
    if (va === null) return 1;
    if (vb === null) return -1;
    return (
      dir *
      va.localeCompare(vb, undefined, { numeric: true, sensitivity: "base" })
    );
  });
}

/** Clicking a column sorts by it; clicking it again turns the order round. */
export function nextSort(sort: Sort | null, key: SortKey): Sort {
  const flip = sort?.key === key && sort.dir === "asc";
  return { key, dir: flip ? "desc" : "asc" };
}

const SORT_COLUMNS: [SortKey, string][] = [
  ["name", "Dataset Name"],
  ["type", "Type"],
  ["assay", "Assay Type"],
  ["biosample", "Biosample"],
  ["output", "Output"],
  ["target", "Assay Target"],
  ["assembly", "Assembly"],
  ["collections", "Collections"],
];

// The Data Library's file table, shared by Browse and Explore's file selection.
// With `onSort`, the column headings sort the list.
export function FileTableHead({
  selectableCount,
  selectedCount,
  onToggleAll,
  sort,
  onSort,
}: {
  selectableCount: number;
  selectedCount: number;
  onToggleAll: () => void;
  sort?: Sort | null;
  onSort?: (key: SortKey) => void;
}) {
  return (
    <TableHead>
      <TableRow
        sx={{
          bgcolor: "#F5F7FA",
          "& th": {
            fontWeight: 500,
            fontSize: 14,
            letterSpacing: "1px",
            textTransform: "uppercase",
            color: "#4E5A63",
            whiteSpace: "nowrap",
          },
        }}
      >
        <TableCell padding="checkbox">
          <Checkbox
            size="small"
            disabled={selectableCount === 0}
            checked={selectableCount > 0 && selectedCount === selectableCount}
            indeterminate={selectedCount > 0 && selectedCount < selectableCount}
            onChange={onToggleAll}
          />
        </TableCell>
        {SORT_COLUMNS.map(([key, label]) => (
          <TableCell
            key={key}
            sortDirection={sort?.key === key ? sort.dir : false}
          >
            {onSort ? (
              <TableSortLabel
                active={sort?.key === key}
                direction={sort?.key === key ? sort.dir : "asc"}
                onClick={() => onSort(key)}
              >
                {label}
              </TableSortLabel>
            ) : (
              label
            )}
          </TableCell>
        ))}
        <TableCell sx={{ minWidth: 300 }}>Description</TableCell>
      </TableRow>
    </TableHead>
  );
}

// The columns that can become tags, in the header's order.
const TAG_COLUMNS: LibraryTagKey[] = ["assay", "biosample", "output", "target"];

// A chip when the value becomes a tag (the row is ticked and the key applied),
// plain text when it doesn't.
function TagCell({
  file,
  tagKey,
  edits,
  selected,
}: {
  file: CfdbFile;
  tagKey: LibraryTagKey;
  edits: TagEdits;
  selected: boolean;
}) {
  const tag = selected && resolvedLibraryTag(file, tagKey, edits);
  if (tag) return <TagChip tag={tag} size="small" />;
  return (
    <Typography sx={{ fontSize: 14, color: "grey.800" }}>
      {libraryTagValue(file, tagKey) ?? "—"}
    </Typography>
  );
}

// `React.memo` so toggling one checkbox doesn't re-render thousands of
// rows. The parent passes a stable `onToggle` (useCallback) and the `file`
// reference is stable across renders (React Query keeps the array identity
// stable while the query is fresh), so a default shallow compare works.
export const DatasetRow = memo(function DatasetRow({
  file,
  selected,
  disabled,
  expanded,
  onToggle,
  onToggleExpanded,
  measureRef,
  dataIndex,
  tagEdits,
}: {
  file: CfdbFile;
  selected: boolean;
  disabled: boolean;
  expanded: boolean;
  onToggle: (file: CfdbFile) => void;
  onToggleExpanded: (id: string) => void;
  measureRef: (el: HTMLElement | null) => void;
  dataIndex: number;
  // Which columns become tags; a stable object, so rows stay memoized.
  tagEdits: TagEdits;
}) {
  const description = firstCollectionWithField(file, "description");
  const collections = file.collections ?? [];

  const CELL_TEXT_SX = { fontSize: 14, color: "#4E5A63" } as const;

  // Detect whether the clamped description is actually being cut off.
  // If everything fits in two lines there's nothing to expand, so we
  // suppress the "Show More" affordance. Only re-measure in the
  // collapsed state — when expanded the clamp is off and heights match
  // by definition.
  const descRef = useRef<HTMLSpanElement>(null);
  const [isOverflowing, setIsOverflowing] = useState(false);
  useLayoutEffect(() => {
    if (expanded) return;
    const el = descRef.current;
    if (!el) return;
    setIsOverflowing(el.scrollHeight > el.clientHeight);
  }, [description, expanded]);

  return (
    <TableRow hover ref={measureRef} data-index={dataIndex} selected={selected}>
      <TableCell padding="checkbox">
        <Checkbox
          size="small"
          checked={selected}
          disabled={disabled}
          onChange={() => onToggle(file)}
        />
      </TableCell>
      <TableCell>
        <Stack sx={{ gap: "5px" }}>
          <Typography
            sx={{
              fontSize: 14,
              fontWeight: 500,
              lineHeight: 1.2,
              color: "#010101",
            }}
          >
            {file.filename}
          </Typography>
          {(() => {
            const accession = getFileAccession(file);
            return file.persistentId ? (
              <Typography
                component="a"
                href={file.persistentId}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Open ${accession} on ${file.dcc.dccName}`}
                // Stop the click from bubbling to the row (which would
                // toggle the checkbox); the accession is a link, not a
                // selection affordance.
                onClick={(e) => e.stopPropagation()}
                sx={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 0.5,
                  fontSize: 12,
                  fontWeight: 400,
                  lineHeight: 1.2,
                  color: "#010101",
                  textDecoration: "underline",
                  "&:hover": { color: "#4E5A63" },
                }}
              >
                {accession}
                <LinkSimple size={14} style={{ flexShrink: 0 }} />
              </Typography>
            ) : (
              <Typography
                sx={{
                  fontSize: 12,
                  fontWeight: 400,
                  lineHeight: 1.2,
                  color: "#010101",
                }}
              >
                {accession}
              </Typography>
            );
          })()}
        </Stack>
      </TableCell>
      <TableCell>
        <Typography sx={CELL_TEXT_SX}>
          {file.fileFormat?.name ?? "—"}
        </Typography>
      </TableCell>
      {TAG_COLUMNS.map((key) => (
        <TableCell key={key}>
          <TagCell
            file={file}
            tagKey={key}
            edits={tagEdits}
            selected={selected}
          />
        </TableCell>
      ))}
      <TableCell>
        <Typography sx={CELL_TEXT_SX}>{file.genomeAssembly ?? "—"}</Typography>
      </TableCell>
      <TableCell>
        {collections.length === 0 ? (
          <Typography sx={CELL_TEXT_SX}>—</Typography>
        ) : (
          <Typography sx={CELL_TEXT_SX}>
            {collections.map((c, i) => {
              const label = c.abbreviation || c.name || c.localId;
              return (
                <span key={c.localId}>
                  {i > 0 && ", "}
                  {c.persistentId ? (
                    <Typography
                      component="a"
                      href={c.persistentId}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      sx={{
                        ...CELL_TEXT_SX,
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 0.25,
                        textDecoration: "underline",
                        "&:hover": { color: "#010101" },
                      }}
                    >
                      {label}
                      <LinkSimple size={14} style={{ flexShrink: 0 }} />
                    </Typography>
                  ) : (
                    label
                  )}
                </span>
              );
            })}
          </Typography>
        )}
      </TableCell>
      <TableCell sx={{ minWidth: 300, maxWidth: 400 }}>
        {description ? (
          <>
            <Typography
              ref={descRef}
              sx={{
                ...CELL_TEXT_SX,
                display: "-webkit-box",
                WebkitLineClamp: expanded ? "unset" : 2,
                WebkitBoxOrient: "vertical",
                overflow: "hidden",
              }}
            >
              {description}
            </Typography>
            {(isOverflowing || expanded) && (
              <Typography
                component="button"
                onClick={() => onToggleExpanded(file.localId)}
                sx={{
                  mt: 0.5,
                  background: "none",
                  border: "none",
                  p: 0,
                  cursor: "pointer",
                  fontSize: 14,
                  fontWeight: 500,
                  color: "#010101",
                  textDecoration: "underline",
                }}
              >
                {expanded ? "Show Less" : "Show More"}
              </Typography>
            )}
          </>
        ) : (
          <Typography sx={CELL_TEXT_SX}>—</Typography>
        )}
      </TableCell>
    </TableRow>
  );
});
