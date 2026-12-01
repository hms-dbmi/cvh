import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import Chip from "@mui/material/Chip";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import FormControlLabel from "@mui/material/FormControlLabel";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import Switch from "@mui/material/Switch";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useState } from "react";
import plural from "../../../utils/plural";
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

// The mockup's spacing: a rule above the actions, and room around them.
const ACTIONS_SX = {
  borderTop: "1px solid",
  borderColor: "grey.300",
  px: 3,
  py: 2,
} as const;

const KEY_LIMIT = { htmlInput: { maxLength: MAX_KEY_LENGTH } };
const VALUE_LIMIT = { htmlInput: { maxLength: MAX_TAG_LENGTH } };

/** Change one library key for the selected files: its name and its values. */
export function LibraryTagEditor({
  libraryKey,
  initial,
  fileCount,
  appliedKeys,
  onDone,
  onReset,
  onCancel,
}: {
  // The key's library name, e.g. "biosample", shown when it's been renamed.
  libraryKey: LibraryTagKey;
  initial: { key: string; on: boolean; rows: ValueRow[] };
  fileCount: number;
  // Normalized keys the selection is already tagged with, this one aside.
  appliedKeys: Set<string>;
  onDone: (edit: { key: string; on: boolean; rows: ValueRow[] }) => void;
  onReset: () => void;
  onCancel: () => void;
}) {
  const [key, setKey] = useState(initial.key);
  const [on, setOn] = useState(initial.on);
  const [rows, setRows] = useState(initial.rows);
  const updateRow = (source: string, change: Partial<ValueRow>) =>
    setRows((prev) =>
      prev.map((row) => (row.source === source ? { ...row, ...change } : row)),
    );
  // Values only need names while the tag is applied.
  const incomplete =
    !key.trim() || (on && rows.some((row) => row.on && !row.tag.trim()));
  const clash = on && appliedKeys.has(normalizeKey(key));

  return (
    // Wide enough for values like "plus strand signal of unique reads".
    <Dialog open onClose={onCancel} fullWidth maxWidth="md">
      <DialogTitle>Edit Tag</DialogTitle>
      <DialogContent>
        <Stack spacing={2.5}>
          <Typography variant="body2" color="text.secondary">
            Applies to the {plural(fileCount, "selected dataset")}.
          </Typography>
          {/* Tops aligned: the title's helper text sits below it. */}
          <Stack direction="row" spacing={2} alignItems="flex-start">
            <TextField
              label="Title"
              size="small"
              value={key}
              onChange={(e) => setKey(e.target.value)}
              helperText={
                normalizeKey(key) === libraryKey ? " " : `was ${libraryKey}`
              }
              slotProps={KEY_LIMIT}
            />
            <FormControlLabel
              control={
                <Switch
                  checked={on}
                  onChange={(e) => setOn(e.target.checked)}
                />
              }
              label="Apply this tag"
              sx={{ ml: "auto", mr: 0 }}
            />
          </Stack>
          {clash && (
            <Alert severity="warning">
              These datasets are already tagged with <b>{key.trim()}</b>, so
              each would have two. Use a different title.
            </Alert>
          )}
          <Typography variant="body2" color="text.secondary">
            Rename a value to change its tag; two values with the same name
            become one tag. Untick a value to leave those datasets without this
            tag.
          </Typography>
          <Box
            sx={{
              border: "1px solid",
              borderColor: "grey.300",
              borderRadius: "8px",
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
                <TableRow
                  sx={{ bgcolor: "grey.100", "& th": { fontWeight: 600 } }}
                >
                  <TableCell padding="checkbox" />
                  {/* The input gets the room; the library value can wrap. */}
                  <TableCell sx={{ width: "50%" }}>Tag Value</TableCell>
                  <TableCell>Library Value</TableCell>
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
                        disabled={!on}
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
                        disabled={!on || !row.on}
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
      <DialogActions sx={ACTIONS_SX}>
        <Button onClick={onReset} sx={{ mr: "auto" }}>
          Reset to Library Values
        </Button>
        <Button onClick={onCancel}>Cancel</Button>
        <Button
          variant="contained"
          disabled={incomplete}
          onClick={() => onDone({ key: key.trim(), on, rows })}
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
  fileCount,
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
  fileCount: number;
  // Normalized keys the selection is already tagged with, this tag aside.
  appliedKeys: Set<string>;
  workspaceTags: { key?: string | null; tag: string }[];
  // The library key behind an applied title, so the user can edit that one.
  libraryKeyFor: (key: string) => LibraryTagKey | undefined;
  onEditLibraryKey: (libraryKey: LibraryTagKey) => void;
  onDone: (tag: { key: string; tag: string }) => void;
  onRemove?: () => void;
  onCancel: () => void;
}) {
  const [key, setKey] = useState(initial.key);
  const [tag, setTag] = useState(initial.tag);
  const normalized = normalizeKey(key);
  const clash = normalized !== "" && appliedKeys.has(normalized);
  const libraryKey = clash ? libraryKeyFor(key) : undefined;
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
      <DialogTitle>{isNew ? "Add Tag" : "Edit Tag"}</DialogTitle>
      <DialogContent>
        <Stack spacing={2.5} sx={{ pt: 1 }}>
          <Typography variant="body2" color="text.secondary">
            Added to the {plural(fileCount, "selected dataset")}.
          </Typography>
          <TextField
            label="Title"
            size="small"
            value={key}
            onChange={(e) => setKey(e.target.value)}
            placeholder="e.g. set"
            slotProps={KEY_LIMIT}
            sx={{ maxWidth: 260 }}
          />
          {clash && (
            <Alert severity="warning">
              These datasets are already tagged with <b>{key.trim()}</b>, so
              each would have two. Use a different title, or change the existing
              tag instead.
              {libraryKey && (
                <>
                  {" "}
                  <Link
                    component="button"
                    type="button"
                    onClick={() => onEditLibraryKey(libraryKey)}
                    sx={{ verticalAlign: "baseline" }}
                  >
                    Edit the {key.trim()} tag
                  </Link>
                </>
              )}
            </Alert>
          )}
          {workspaceValues.length > 0 && (
            <Alert severity="info">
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
            </Alert>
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
      <DialogActions sx={ACTIONS_SX}>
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
