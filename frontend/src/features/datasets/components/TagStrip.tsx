import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import Divider from "@mui/material/Divider";
import ListSubheader from "@mui/material/ListSubheader";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { CaretDown, CaretRight, Plus, Tag } from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";
import type { CfdbFile } from "../../../api/cfdb";
import { useSnackbarActions } from "../../../components/Snackbar/useSnackbarStore";
import plural from "../../../utils/plural";
import {
  appliedKeys,
  type CustomTag,
  distinctTagCount,
  fetchLibraryFields,
  LIBRARY_FIELDS,
  type LibraryTagKey,
  needsFields,
  normalizeKey,
  pickableFields,
  pickedFields,
  repeatedKeys,
  resolvedLibraryTag,
  resolveLibraryKey,
  type TagEdits,
  valueCounts,
  valueEditFor,
} from "../libraryTags";
import { CustomTagEditor, LibraryTagEditor } from "./TagEditors";

// What the strip needs from the library dialog, which keeps the edits so
// they survive switching tabs and reach the add.
export type Tagging = {
  edits: TagEdits;
  onChange: (edits: TagEdits) => void;
  // The workspace's tags, to offer values it already uses.
  workspaceTags: { key?: string | null; tag: string }[];
  // Puts records fetched with more library fields back into the selection.
  onFilesChange: (files: CfdbFile[]) => void;
};

/**
 * Fetches the picked on-demand fields for selected files that don't have
 * them yet: all of them right after a pick, and files selected later. Returns
 * the fields still loading. If cfdb can't be reached, picks with nothing
 * loaded are dropped so they can be picked again.
 */
function useLibraryFieldFetch(files: CfdbFile[], tagging: Tagging) {
  const { toastError } = useSnackbarActions();
  const [loading, setLoading] = useState(false);
  const latest = useRef(tagging);
  latest.current = tagging;
  const picked = pickedFields(tagging.edits);
  const missing = files.filter((file) => needsFields(file, picked));
  // One request per set of fields and files, so a re-render doesn't refetch.
  const request =
    picked.length && missing.length
      ? `${picked.join("|")}:${missing.map((file) => file.localId).join(",")}`
      : "";

  // biome-ignore lint/correctness/useExhaustiveDependencies: `request` stands for `picked` and `missing`.
  useEffect(() => {
    if (!request) return;
    let current = true;
    setLoading(true);
    fetchLibraryFields(missing, picked)
      .then((fetched) => {
        if (current) latest.current.onFilesChange(fetched);
      })
      .catch(() => {
        if (!current) return;
        const { edits, onChange } = latest.current;
        const unloaded = picked.filter(
          (key) => !files.some((file) => file.fetchedFields?.includes(key)),
        );
        const library = { ...edits.library };
        for (const key of unloaded) delete library[key];
        onChange({ ...edits, library });
        toastError(
          `Couldn’t load ${picked.join(", ")} from the library. Try again.`,
        );
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [request]);

  return loading
    ? picked.filter((key) =>
        missing.some((file) => !file.fetchedFields?.includes(key)),
      )
    : [];
}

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
  tagging,
  newTag = { key: "", tag: "" },
}: {
  files: CfdbFile[];
  tagging: Tagging;
  // What Add Tag starts with, e.g. a name for an Explore selection.
  newTag?: { key: string; tag: string };
}) {
  const { edits, onChange, workspaceTags } = tagging;
  const [editing, setEditing] = useState<Editing | null>(null);
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const loading = useLibraryFieldFetch(files, tagging);
  if (files.length === 0) return null;

  // Every listed key the files have a value for, even one whose values are
  // all left out, so it can be turned back on; on-demand fields once picked,
  // even if a record fetched for another reason already has their values.
  const libraryKeys = LIBRARY_FIELDS.flatMap(({ key, listed }) =>
    (listed ? valueCounts(files, key).size > 0 : edits.library[key])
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

  // On-demand fields not picked yet, for the Add Tag menu.
  const pickable = pickableFields(files, edits);
  const closeMenu = () => setMenuAnchor(null);

  // The library key the files are already tagged with under this title.
  const libraryKeyFor = (title: string) =>
    LIBRARY_FIELDS.find(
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
      on: valueEditFor(edit, source)?.on ?? true,
      tag: valueEditFor(edit, source)?.tag ?? source,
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
            detail={loading.includes(key) ? "loading…" : plural(count, "value")}
            disabled={loading.includes(key)}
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
          endIcon={<CaretDown size={12} />}
          aria-haspopup="menu"
          onClick={(e) => setMenuAnchor(e.currentTarget)}
          sx={{
            border: "1px dashed",
            borderRadius: "16px",
            px: 1.5,
            textTransform: "none",
          }}
        >
          Add Tag
        </Button>
        <Menu
          anchorEl={menuAnchor}
          open={menuAnchor !== null}
          onClose={closeMenu}
        >
          {pickable.length > 0 && (
            <ListSubheader sx={{ lineHeight: "32px" }}>
              From the library
            </ListSubheader>
          )}
          {pickable.map((field) => (
            <MenuItem
              key={field.key}
              onClick={() => {
                // Fetched for the selected files once picked.
                setLibrary(field.key, { key: field.key, on: true, values: {} });
                closeMenu();
              }}
            >
              {field.key}
            </MenuItem>
          ))}
          {pickable.length > 0 && <Divider />}
          <MenuItem
            onClick={() => {
              setEditing({ kind: "new" });
              closeMenu();
            }}
          >
            Your own tag…
          </MenuItem>
        </Menu>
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
  disabled = false,
  on,
  onToggle,
  onOpen,
}: {
  name: string;
  detail: string;
  disabled?: boolean;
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
        disabled={disabled}
        onChange={onToggle}
        sx={{ p: 0.5, ml: 0.5 }}
        slotProps={{ input: { "aria-label": `Apply ${name}` } }}
      />
      <Button
        size="small"
        disabled={disabled}
        onClick={onOpen}
        endIcon={<CaretRight size={12} />}
        title={`${name} · ${detail}`}
        sx={{
          textTransform: "none",
          color: on ? "text.primary" : "text.secondary",
          px: 1,
          minWidth: 0,
          maxWidth: 320,
        }}
      >
        <b>{name}</b>{" "}
        <Typography
          component="span"
          sx={{
            fontSize: 13,
            color: "#4E5A63",
            ml: 0.5,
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
