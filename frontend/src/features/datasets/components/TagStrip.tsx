import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import Collapse from "@mui/material/Collapse";
import Divider from "@mui/material/Divider";
import ListSubheader from "@mui/material/ListSubheader";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import {
  CaretDown,
  CaretRight,
  CaretUp,
  Plus,
  Tag,
} from "@phosphor-icons/react";
import { useEffect, useId, useRef, useState } from "react";
import { type CfdbFile, getDccShortName } from "../../../api/cfdb";
import Banner from "../../../components/Banner";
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
 * Fetches the picked on-demand fields that are on for selected files that
 * don't have them yet: all of them right after a pick, and files selected
 * later, while earlier requests carry on. Files a request failed for aren't
 * asked for again until the picked fields change (e.g. unticking one, which
 * also cancels what's running, then ticking it again). Returns the fields
 * still loading.
 */
function useLibraryFieldFetch(files: CfdbFile[], tagging: Tagging) {
  const { toastError } = useSnackbarActions();
  const [running, setRunning] = useState(0);
  const latest = useRef(tagging);
  latest.current = tagging;
  // What's being fetched: for which fields, which files, the requests to
  // cancel if the fields change, and the files that failed for these fields.
  const inflight = useRef({
    fields: "",
    ids: new Set<string>(),
    controllers: new Set<AbortController>(),
    failed: new Set<string>(),
  });
  const picked = pickedFields(tagging.edits);
  const fields = picked.join("|");
  const missing = files.filter((file) => needsFields(file, picked));
  const sameFields = inflight.current.fields === fields;
  // Leaving out running and failed files keeps the request key from coming
  // back to a failed one, which would retry it in a loop.
  const toFetch = missing.filter(
    (file) =>
      !(
        sameFields &&
        (inflight.current.ids.has(file.localId) ||
          inflight.current.failed.has(file.localId))
      ),
  );
  // One request per set of fields and files, so a re-render doesn't refetch.
  const request =
    picked.length && toFetch.length
      ? `${fields}:${toFetch.map((file) => file.localId).join(",")}`
      : "";

  // Other fields than the running requests ask for: cancel them.
  useEffect(() => {
    if (inflight.current.fields === fields) return;
    for (const controller of inflight.current.controllers) controller.abort();
    inflight.current = {
      fields,
      ids: new Set(),
      controllers: new Set(),
      failed: new Set(),
    };
    setRunning(0);
  }, [fields]);

  useEffect(
    () => () => {
      for (const controller of inflight.current.controllers) controller.abort();
    },
    [],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: `request` stands for `picked` and `toFetch`.
  useEffect(() => {
    const now = inflight.current;
    const batch = toFetch.filter((file) => !now.ids.has(file.localId));
    if (!request || batch.length === 0) return;
    const controller = new AbortController();
    now.controllers.add(controller);
    for (const file of batch) now.ids.add(file.localId);
    setRunning((n) => n + 1);
    fetchLibraryFields(batch, picked, controller.signal)
      .then((fetched) => {
        if (!controller.signal.aborted) latest.current.onFilesChange(fetched);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        for (const file of batch) now.failed.add(file.localId);
        const { edits, onChange } = latest.current;
        // A pick nothing loaded for, and that the user hasn't renamed or
        // changed, is dropped so it can be picked again from the menu. The
        // rest stay; ticking one off and on again retries it.
        const dropped = picked.filter((key) => {
          const edit = edits.library[key];
          return (
            !files.some((file) => file.fetchedFields?.includes(key)) &&
            edit?.key === key &&
            Object.keys(edit.values).length === 0
          );
        });
        if (dropped.length > 0) {
          const library = { ...edits.library };
          for (const key of dropped) delete library[key];
          onChange({ ...edits, library });
        }
        // Name only the fields some file was still missing.
        const failed = picked.filter((key) =>
          batch.some((file) => !file.fetchedFields?.includes(key)),
        );
        const names = failed.join(", ");
        toastError(
          failed.every((key) => dropped.includes(key))
            ? `Couldn’t load ${names} from ${getDccShortName(files[0].dcc)}. Try again.`
            : `Couldn’t load ${names} for every selected file. Untick ${failed.length === 1 ? "it" : "them"} and tick again to retry.`,
        );
      })
      .finally(() => {
        if (controller.signal.aborted) return;
        now.controllers.delete(controller);
        for (const file of batch) now.ids.delete(file.localId);
        setRunning((n) => n - 1);
      });
  }, [request]);

  return running > 0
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
  const menuId = useId();
  const buttonId = useId();
  const contentId = useId();
  // Collapsible like the Quick Dataset ID Lookup, to give the table room.
  const [open, setOpen] = useState(true);
  const shell = {
    open,
    onToggle: () => setOpen((v) => !v),
    contentId,
  };
  const loading = useLibraryFieldFetch(files, tagging);
  // Shown before anything is selected, so selecting the first dataset fills
  // the strip in place instead of pushing the table down.
  if (files.length === 0) {
    return (
      <StripShell {...shell}>
        <Typography
          sx={{
            fontSize: 13,
            color: "grey.800",
            minHeight: ROW_HEIGHT,
            display: "flex",
            alignItems: "center",
          }}
        >
          Select datasets to see and edit their tags.
        </Typography>
      </StripShell>
    );
  }
  // Where the library values come from, e.g. ENCODE: the selected files
  // are all from the one library open in the dialog.
  const source = getDccShortName(files[0].dcc);

  // Every listed key the files have a value for, even one whose values are
  // all left out, so it can be turned back on; on-demand fields once picked,
  // even if a record fetched for another reason already has their values.
  const libraryKeys = LIBRARY_FIELDS.flatMap(({ key, fields }) =>
    (fields ? edits.library[key] : valueCounts(files, key).size > 0)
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

  // The library key the files are already tagged with under this title,
  // and that tag's title as the strip shows it.
  const libraryKeyFor = (title: string) => {
    const key = LIBRARY_FIELDS.find(
      ({ key }) =>
        normalizeKey(resolveLibraryKey(edits, key).key) ===
          normalizeKey(title) &&
        files.some((file) => resolvedLibraryTag(file, key, edits)),
    )?.key;
    return key ? { key, title: resolveLibraryKey(edits, key).key } : undefined;
  };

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
    const shown = new Set(rows.map((row) => row.source));
    const hiddenEdits = Object.entries(edit.values).some(
      ([source, value]) => !shown.has(source) && value.tag !== source,
    );
    editor = (
      <LibraryTagEditor
        key={`library-${libraryKey}`}
        libraryKey={libraryKey}
        sourceName={source}
        initial={{ key: edit.key, on: edit.on, rows }}
        hiddenEdits={hiddenEdits}
        appliedKeys={appliedKeys(files, edits, libraryKey)}
        onCancel={() => setEditing(null)}
        onDone={(result) => {
          setLibrary(libraryKey, {
            key: result.key,
            // Leaving out every value turns the tag off, so the strip doesn't
            // show it ticked with nothing to add; bringing one back turns it
            // on again.
            on: (() => {
              if (result.rows.length === 0) return edit.on;
              if (result.rows.every((row) => !row.on)) return false;
              return edit.on || rows.every((row) => !row.on);
            })(),
            // Kept per library value, so values seen later keep their names.
            values: {
              // A reset drops renames everywhere but keeps values left out.
              ...(result.reset
                ? Object.fromEntries(
                    Object.entries(edit.values)
                      .filter(([, value]) => !value.on)
                      .map(([source]) => [source, { on: false, tag: source }]),
                  )
                : edit.values),
              ...Object.fromEntries(
                result.rows
                  // After a reset, only rows changed since; an untouched
                  // reset stores `{}` like a fresh key. Without one, an
                  // unchanged row is what undoes an earlier rename.
                  .filter(
                    (row) =>
                      !result.reset || !row.on || row.tag.trim() !== row.source,
                  )
                  .map((row) => [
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
    <StripShell
      {...shell}
      after={
        <>
          {/* Outside the collapse: a clash matters even with the tags hidden. */}
          {repeated.length > 0 && (
            <Box sx={{ mt: 1 }}>
              <Banner severity="libraryWarning" title="Duplicate Tag Title">
                Each dataset would get two tags titled{" "}
                {repeated.map((key, i) => (
                  <span key={key}>
                    {i > 0 && ", "}
                    <b>{key}</b>
                  </span>
                ))}
                . Rename or untick one.
              </Banner>
            </Box>
          )}
          {editor}
        </>
      }
    >
      <Stack
        direction="row"
        flexWrap="wrap"
        gap={1}
        alignItems="center"
        sx={{ minHeight: ROW_HEIGHT }}
      >
        {libraryKeys.map(({ key, count, edit }) => (
          <KeyEntry
            key={key}
            name={edit.key}
            detail={loading.includes(key) ? "loading…" : plural(count, "value")}
            disabled={loading.includes(key)}
            on={edit.on}
            onToggle={() =>
              // Ticking a tag whose values are all left out brings them back,
              // so a ticked tag always adds something.
              setLibrary(
                key,
                edit.on || count > 0
                  ? { ...edit, on: !edit.on }
                  : {
                      ...edit,
                      on: true,
                      values: Object.fromEntries(
                        Object.entries(edit.values).map(
                          ([value, valueEdit]) => [
                            value,
                            { ...valueEdit, on: true },
                          ],
                        ),
                      ),
                    },
              )
            }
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
          id={buttonId}
          aria-haspopup="menu"
          aria-controls={menuAnchor ? menuId : undefined}
          aria-expanded={menuAnchor !== null}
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
          id={menuId}
          anchorEl={menuAnchor}
          open={menuAnchor !== null}
          onClose={closeMenu}
          MenuListProps={{ "aria-labelledby": buttonId }}
        >
          {pickable.length > 0 && (
            // A heading for the items below, not an item itself.
            <ListSubheader role="presentation" sx={{ lineHeight: "32px" }}>
              From {source} metadata
            </ListSubheader>
          )}
          {pickable.map((field) => (
            <MenuItem
              key={field.key}
              onClick={() => {
                // Fetched for the selected files once picked.
                setLibrary(field.key, {
                  key: field.key,
                  on: true,
                  values: {},
                });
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
    </StripShell>
  );
}

const STRIP_SX = {
  border: "1px solid",
  borderColor: "grey.300",
  borderRadius: "8px",
  bgcolor: "grey.100",
  px: 2,
  py: 1.5,
} as const;

// The gap under the header, inside the collapse so it closes with it.
const CONTENT_SX = { "& .MuiCollapse-wrapperInner": { pt: 1 } } as const;

// A row of tags, and the empty state's text, take the same height.
const ROW_HEIGHT = 34;

// The strip's box: a header that folds the content away, and what stays
// shown below it either way. No spacing on the box: a closed collapse would
// keep its gap.
function StripShell({
  open,
  onToggle,
  contentId,
  children,
  after,
}: {
  open: boolean;
  onToggle: () => void;
  contentId: string;
  children: React.ReactNode;
  after?: React.ReactNode;
}) {
  return (
    <Stack sx={STRIP_SX}>
      <Stack
        component="button"
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={contentId}
        direction="row"
        alignItems="center"
        spacing={1}
        sx={{
          width: "100%",
          background: "none",
          border: "none",
          p: 0,
          cursor: "pointer",
          color: "inherit",
        }}
      >
        <Tag size={18} aria-hidden />
        <Typography
          component="span"
          sx={{ fontSize: 14, fontWeight: 600, flex: 1, textAlign: "left" }}
        >
          Tags
        </Typography>
        {open ? <CaretUp size={20} /> : <CaretDown size={20} />}
      </Stack>
      <Collapse in={open} id={contentId} sx={CONTENT_SX}>
        {children}
      </Collapse>
      {after}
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
        borderColor: on ? "primary.main" : "grey.300",
      }}
    >
      <Checkbox
        size="small"
        checked={on}
        // Enabled while loading: unticking is how to cancel.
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
            color: "grey.800",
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
