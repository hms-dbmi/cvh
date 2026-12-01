import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { CaretRight, Plus, Tag } from "@phosphor-icons/react";
import { useState } from "react";
import type { CfdbFile } from "../../../api/cfdb";
import plural from "../../../utils/plural";
import {
  appliedKeys,
  type CustomTag,
  distinctTagCount,
  LIBRARY_TAG_KEYS,
  type LibraryTagKey,
  normalizeKey,
  repeatedKeys,
  resolvedLibraryTag,
  resolveLibraryKey,
  type TagEdits,
  valueCounts,
} from "../libraryTags";
import { CustomTagEditor, LibraryTagEditor } from "./TagEditors";

// What the strip needs from the library dialog, which keeps the edits so
// they survive switching tabs and reach the add.
export type Tagging = {
  edits: TagEdits;
  onChange: (edits: TagEdits) => void;
  // The workspace's tags, to offer values it already uses.
  workspaceTags: { key?: string | null; tag: string }[];
};

type Editing =
  | { kind: "library"; key: LibraryTagKey }
  | { kind: "custom"; index: number }
  | { kind: "new" };

/**
 * The tags the selected files will be added with: one entry per key, ticked
 * to apply it, clicked to rename it or change its values.
 */
export default function TagStrip({
  files,
  tagging: { edits, onChange, workspaceTags },
  newTag = { key: "", tag: "" },
}: {
  files: CfdbFile[];
  tagging: Tagging;
  // What Add Tag starts with, e.g. a name for an Explore selection.
  newTag?: { key: string; tag: string };
}) {
  const [editing, setEditing] = useState<Editing | null>(null);
  if (files.length === 0) return null;

  // Every key the files have a value for, even one whose values are all
  // left out, so it can be turned back on.
  const libraryKeys = LIBRARY_TAG_KEYS.flatMap(({ key }) =>
    valueCounts(files, key).size > 0
      ? [
          {
            key,
            count: distinctTagCount(files, key, edits),
            edit: resolveLibraryKey(edits, key),
          },
        ]
      : [],
  );
  const repeated = repeatedKeys(files, edits);

  const setLibrary = (
    key: LibraryTagKey,
    edit: TagEdits["library"][LibraryTagKey],
  ) => onChange({ ...edits, library: { ...edits.library, [key]: edit } });
  const setCustom = (custom: CustomTag[]) => onChange({ ...edits, custom });

  // The library key the files are already tagged with under this title.
  const libraryKeyFor = (title: string) =>
    LIBRARY_TAG_KEYS.find(
      ({ key }) =>
        normalizeKey(resolveLibraryKey(edits, key).key) ===
          normalizeKey(title) &&
        files.some((file) => resolvedLibraryTag(file, key, edits)),
    )?.key;

  let editor: React.ReactNode = null;
  if (editing?.kind === "library") {
    const libraryKey = editing.key;
    const edit = resolveLibraryKey(edits, libraryKey);
    const rows = [...valueCounts(files, libraryKey)].map(([source, count]) => ({
      source,
      count,
      on: edit.values[source]?.on ?? true,
      tag: edit.values[source]?.tag ?? source,
    }));
    editor = (
      <LibraryTagEditor
        key={`library-${libraryKey}`}
        libraryKey={libraryKey}
        initial={{ key: edit.key, on: edit.on, rows }}
        fileCount={files.length}
        appliedKeys={appliedKeys(files, edits, libraryKey)}
        onCancel={() => setEditing(null)}
        onReset={() => {
          // Back to the library's title and values, still on or off as now.
          setLibrary(libraryKey, { key: libraryKey, on: edit.on, values: {} });
          setEditing(null);
        }}
        onDone={(result) => {
          setLibrary(libraryKey, {
            key: result.key,
            on: result.on,
            // Kept per library value, so values seen later keep their names.
            values: {
              ...edit.values,
              ...Object.fromEntries(
                result.rows.map((row) => [
                  row.source,
                  { on: row.on, tag: row.tag.trim() },
                ]),
              ),
            },
          });
          setEditing(null);
        }}
      />
    );
  } else if (editing) {
    const index = editing.kind === "custom" ? editing.index : -1;
    const existing = edits.custom[index];
    editor = (
      <CustomTagEditor
        key={`custom-${index}`}
        initial={existing ?? newTag}
        isNew={!existing}
        fileCount={files.length}
        appliedKeys={appliedKeys(files, edits, index)}
        workspaceTags={workspaceTags}
        libraryKeyFor={libraryKeyFor}
        onEditLibraryKey={(key) => setEditing({ kind: "library", key })}
        onCancel={() => setEditing(null)}
        onRemove={
          existing
            ? () => {
                setCustom(edits.custom.filter((_, i) => i !== index));
                setEditing(null);
              }
            : undefined
        }
        onDone={(tag) => {
          setCustom(
            existing
              ? edits.custom.map((c, i) => (i === index ? { ...c, ...tag } : c))
              : [...edits.custom, { ...tag, on: true }],
          );
          setEditing(null);
        }}
      />
    );
  }

  return (
    <Stack
      spacing={1}
      sx={{
        border: "1px solid #CAD5DA",
        borderRadius: "8px",
        bgcolor: "#F5F7FA",
        px: 2,
        py: 1.5,
      }}
    >
      <Stack direction="row" spacing={1} alignItems="center">
        <Tag size={18} color="#4E5A63" aria-hidden />
        <Typography sx={{ fontSize: 14, fontWeight: 600 }}>
          Tags for the {plural(files.length, "selected dataset")}
        </Typography>
        <Typography sx={{ fontSize: 13, color: "#4E5A63" }}>
          Tick a tag to add it. Click one to rename it or change its values.
        </Typography>
      </Stack>
      <Stack direction="row" flexWrap="wrap" gap={1} alignItems="center">
        {libraryKeys.map(({ key, count, edit }) => (
          <KeyEntry
            key={key}
            name={edit.key}
            detail={plural(count, "value")}
            on={edit.on}
            onToggle={() => setLibrary(key, { ...edit, on: !edit.on })}
            onOpen={() => setEditing({ kind: "library", key })}
          />
        ))}
        {edits.custom.map((custom, index) => (
          <KeyEntry
            // Custom tags have no id; their place in the list is stable.
            // biome-ignore lint/suspicious/noArrayIndexKey: see above
            key={index}
            name={custom.key}
            detail={custom.tag}
            on={custom.on}
            onToggle={() =>
              setCustom(
                edits.custom.map((c, i) =>
                  i === index ? { ...c, on: !c.on } : c,
                ),
              )
            }
            onOpen={() => setEditing({ kind: "custom", index })}
          />
        ))}
        <Button
          size="small"
          startIcon={<Plus size={14} />}
          onClick={() => setEditing({ kind: "new" })}
          sx={{
            border: "1px dashed",
            borderRadius: "16px",
            px: 1.5,
            textTransform: "none",
          }}
        >
          Add Tag
        </Button>
      </Stack>
      {repeated.length > 0 && (
        <Alert severity="warning" sx={{ py: 0 }}>
          Each dataset would get two tags titled{" "}
          {repeated.map((key, i) => (
            <span key={key}>
              {i > 0 && ", "}
              <b>{key}</b>
            </span>
          ))}
          . Rename or untick one.
        </Alert>
      )}
      {editor}
    </Stack>
  );
}

function KeyEntry({
  name,
  detail,
  on,
  onToggle,
  onOpen,
}: {
  name: string;
  detail: string;
  on: boolean;
  onToggle: () => void;
  onOpen: () => void;
}) {
  return (
    <Stack
      direction="row"
      sx={{
        display: "inline-flex",
        alignItems: "center",
        borderRadius: "16px",
        bgcolor: "white",
        pr: 0.5,
        border: "1px solid",
        borderColor: on ? "primary.main" : "#CAD5DA",
      }}
    >
      <Checkbox
        size="small"
        checked={on}
        onChange={onToggle}
        sx={{ p: 0.5, ml: 0.5 }}
        slotProps={{ input: { "aria-label": `Apply ${name}` } }}
      />
      <Button
        size="small"
        onClick={onOpen}
        endIcon={<CaretRight size={12} />}
        aria-label={`Edit ${name} tag`}
        title={`${name} · ${detail}`}
        sx={{
          textTransform: "none",
          color: on ? "text.primary" : "text.secondary",
          px: 1,
          minWidth: 0,
          maxWidth: 320,
        }}
      >
        <b>{name}</b>
        <Typography
          component="span"
          sx={{
            fontSize: 13,
            color: "#4E5A63",
            ml: 0.75,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          · {detail}
        </Typography>
      </Button>
    </Stack>
  );
}
