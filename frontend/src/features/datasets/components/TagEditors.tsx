import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import Chip from "@mui/material/Chip";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { PencilSimple } from "@phosphor-icons/react";
import { useState } from "react";
import Banner from "../../../components/Banner";
import DialogHeader from "../../../components/DialogHeader";
import {
  type LibraryTagKey,
  MAX_KEY_LENGTH,
  MAX_TAG_LENGTH,
  normalizeKey,
} from "../libraryTags";

// A library value in the editor: the tag it becomes and how many files have it.
export type ValueRow = {
  source: string;
  tag: string;
  on: boolean;
  count: number;
};

// The duplicate-title warning's button, a white secondary action.
const EDIT_EXISTING_SX = {
  alignSelf: "flex-start",
  bgcolor: "common.white",
  borderColor: "#CAD5DA",
  color: "#212121",
  borderRadius: "8px",
  px: 1.5,
  py: 0.75,
} as const;

const titleCase = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1);

const KEY_LIMIT = { htmlInput: { maxLength: MAX_KEY_LENGTH } };
const VALUE_LIMIT = { htmlInput: { maxLength: MAX_TAG_LENGTH } };

/** Change one library key for the selected files: its name and its values. */
export function LibraryTagEditor({
  libraryKey,
  sourceName,
  initial,
  hiddenEdits,
  appliedKeys,
  onDone,
  onCancel,
}: {
  // The key's library name, e.g. "biosample", shown when it's been renamed.
  libraryKey: LibraryTagKey;
  // Where the values come from, e.g. "ENCODE".
  sourceName: string;
  initial: { key: string; on: boolean; rows: ValueRow[] };
  // Renamed values outside the selection, which Reset clears too.
  hiddenEdits: boolean;
  // Normalized keys the selection is already tagged with, this one aside.
  appliedKeys: Set<string>;
  // Whether the tag is applied stays the strip's to change. `reset` means
  // earlier edits to values not in this selection go too.
  onDone: (edit: { key: string; rows: ValueRow[]; reset: boolean }) => void;
  onCancel: () => void;
}) {
  const [key, setKey] = useState(initial.key);
  const [rows, setRows] = useState(initial.rows);
  const [reset, setReset] = useState(false);
  // Back to the library's title and values, in the dialog, to be kept with
  // Done or dropped with Cancel.
  const resetToLibrary = () => {
    setKey(libraryKey);
    // Renames only: which values are ticked stays as the user left it.
    setRows((prev) => prev.map((row) => ({ ...row, tag: row.source })));
    setReset(true);
  };
  const updateRow = (source: string, change: Partial<ValueRow>) =>
    setRows((prev) =>
      prev.map((row) => (row.source === source ? { ...row, ...change } : row)),
    );
  const incomplete =
    !key.trim() || rows.some((row) => row.on && !row.tag.trim());
  // Nothing to reset when the title and every value's name are the
  // library's. Unticked values aren't renames.
  const atLibraryValues =
    !hiddenEdits &&
    key === libraryKey &&
    rows.every((row) => row.tag === row.source);
  // Only a tag that's on, with a value ticked, can give files two with one
  // title.
  const clash =
    initial.on &&
    rows.some((row) => row.on) &&
    appliedKeys.has(normalizeKey(key));

  return (
    // Wide enough for values like "plus strand signal of unique reads".
    <Dialog open onClose={onCancel} fullWidth maxWidth="md">
      <DialogHeader onClose={onCancel}>Edit Tag</DialogHeader>
      <DialogContent>
        {/* Room above the title field's label, which the dialog title
            would otherwise crowd. */}
        <Stack spacing={2.5} sx={{ pt: 1 }}>
          {/* At the top, under the dialog's title, where it's seen first. */}
          {clash && (
            <Banner severity="libraryWarning" title="Duplicate Tag Title">
              Selected datasets already have a tag titled <b>{key.trim()}</b>.
              You can save this one as a second tag with the same title or enter
              a different title.
            </Banner>
          )}
          <TextField
            label="Title"
            size="small"
            value={key}
            onChange={(e) => setKey(e.target.value)}
            helperText={
              normalizeKey(key) === libraryKey ? " " : `was ${libraryKey}`
            }
            slotProps={KEY_LIMIT}
            sx={{ maxWidth: 320 }}
          />
          <Box
            sx={{
              border: "1px solid",
              borderColor: "divider",
              borderRadius: 2,
              overflow: "hidden",
            }}
          >
            <Table
              size="small"
              sx={{
                "& td": { borderColor: "grey.200" },
                "& tbody tr:last-of-type td": { borderBottom: 0 },
              }}
            >
              <TableHead>
                <TableRow>
                  <TableCell padding="checkbox" />
                  {/* The input gets the room; the library value can wrap. */}
                  <TableCell sx={{ width: "50%" }}>Tag Value</TableCell>
                  <TableCell>{sourceName} Value</TableCell>
                  <TableCell align="right" sx={{ whiteSpace: "nowrap" }}>
                    Datasets
                  </TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.source}>
                    <TableCell padding="checkbox">
                      <Checkbox
                        size="small"
                        checked={row.on}
                        onChange={(e) =>
                          updateRow(row.source, { on: e.target.checked })
                        }
                        slotProps={{
                          input: { "aria-label": `Apply ${row.source}` },
                        }}
                      />
                    </TableCell>
                    <TableCell>
                      <TextField
                        size="small"
                        fullWidth
                        value={row.tag}
                        disabled={!row.on}
                        onChange={(e) =>
                          updateRow(row.source, { tag: e.target.value })
                        }
                        slotProps={{
                          htmlInput: {
                            maxLength: MAX_TAG_LENGTH,
                            "aria-label": `Tag for ${row.source}`,
                          },
                        }}
                      />
                    </TableCell>
                    <TableCell sx={{ color: "grey.800" }}>
                      {row.source}
                    </TableCell>
                    <TableCell align="right">{row.count}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Box>
          {rows.length === 0 && (
            <Typography variant="body2" color="text.secondary">
              None of the selected files have this in the library.
            </Typography>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button
          onClick={resetToLibrary}
          disabled={atLibraryValues}
          sx={{ mr: "auto" }}
        >
          Reset to {sourceName} Values
        </Button>
        <Button onClick={onCancel}>Cancel</Button>
        <Button
          variant="contained"
          disabled={incomplete}
          onClick={() => onDone({ key: key.trim(), rows, reset })}
        >
          {clash ? "Save Anyway" : "Done"}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

/**
 * Add or change a tag of the user's own, given to every selected file. Says
 * so when the selection already gets a tag with that title, and offers the
 * values the workspace already uses with it.
 */
export function CustomTagEditor({
  initial,
  isNew,
  appliedKeys,
  workspaceTags,
  libraryKeyFor,
  onEditLibraryKey,
  onDone,
  onRemove,
  onCancel,
}: {
  initial: { key: string; tag: string };
  isNew: boolean;
  // Normalized keys the selection is already tagged with, this tag aside.
  appliedKeys: Set<string>;
  workspaceTags: { key?: string | null; tag: string }[];
  // The library key behind an applied title, so the user can edit that one.
  libraryKeyFor: (
    key: string,
  ) => { key: LibraryTagKey; title: string } | undefined;
  onEditLibraryKey: (libraryKey: LibraryTagKey) => void;
  onDone: (tag: { key: string; tag: string }) => void;
  onRemove?: () => void;
  onCancel: () => void;
}) {
  const [key, setKey] = useState(initial.key);
  const [tag, setTag] = useState(initial.tag);
  const normalized = normalizeKey(key);
  const clash = normalized !== "" && appliedKeys.has(normalized);
  const existing = clash ? libraryKeyFor(key) : undefined;
  const workspaceValues = normalized
    ? [
        ...new Set(
          workspaceTags
            .filter((t) => normalizeKey(t.key ?? "") === normalized)
            .map((t) => t.tag),
        ),
      ]
    : [];

  let doneLabel = isNew ? "Add Tag" : "Done";
  if (clash) doneLabel = isNew ? "Add Anyway" : "Save Anyway";

  return (
    <Dialog open onClose={onCancel} fullWidth maxWidth="sm">
      <DialogHeader onClose={onCancel}>
        {isNew ? "Add Tag" : "Edit Tag"}
      </DialogHeader>
      <DialogContent>
        <Stack spacing={2.5} sx={{ pt: 1 }}>
          {/* At the top, under the dialog's title, where it's seen first. */}
          {clash && (
            <Banner
              severity="libraryWarning"
              title="Duplicate Tag Title"
              action={
                existing && (
                  <Button
                    variant="outlined"
                    startIcon={<PencilSimple size={20} />}
                    onClick={() => onEditLibraryKey(existing.key)}
                    sx={EDIT_EXISTING_SX}
                  >
                    Edit {titleCase(existing.title)} Tag
                  </Button>
                )
              }
            >
              Selected datasets already have a tag titled <b>{key.trim()}</b>.
              You can add this one as a second tag with the same title, enter a
              different title or edit the existing tag.
            </Banner>
          )}
          <TextField
            label="Title"
            size="small"
            value={key}
            onChange={(e) => setKey(e.target.value)}
            placeholder="e.g. set"
            slotProps={KEY_LIMIT}
            sx={{ maxWidth: 260 }}
          />
          {/* One banner at a time: the duplicate warning comes first, and
              the values to reuse return once the title is unique. */}
          {!clash && workspaceValues.length > 0 && (
            <Banner severity="info">
              This workspace already has <b>{key.trim()}</b> tags. Reuse a
              value:
              <Stack direction="row" flexWrap="wrap" gap={1} sx={{ mt: 1 }}>
                {workspaceValues.map((value) => (
                  <Chip
                    key={value}
                    label={value}
                    size="small"
                    variant="outlined"
                    onClick={() => setTag(value)}
                  />
                ))}
              </Stack>
            </Banner>
          )}
          <TextField
            label="Value"
            size="small"
            value={tag}
            onChange={(e) => setTag(e.target.value)}
            placeholder="e.g. replicate 1"
            slotProps={VALUE_LIMIT}
          />
        </Stack>
      </DialogContent>
      <DialogActions>
        {onRemove && (
          <Button color="error" onClick={onRemove} sx={{ mr: "auto" }}>
            Remove Tag
          </Button>
        )}
        <Button onClick={onCancel}>Cancel</Button>
        <Button
          variant="contained"
          disabled={!key.trim() || !tag.trim()}
          onClick={() => onDone({ key: key.trim(), tag: tag.trim() })}
        >
          {doneLabel}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
