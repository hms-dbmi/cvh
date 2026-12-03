import Box from "@mui/material/Box";
import Button, { type ButtonProps } from "@mui/material/Button";
import ButtonBase from "@mui/material/ButtonBase";
import Checkbox from "@mui/material/Checkbox";
import Chip from "@mui/material/Chip";
import CircularProgress from "@mui/material/CircularProgress";
import Collapse from "@mui/material/Collapse";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogContentText from "@mui/material/DialogContentText";
import Grid from "@mui/material/Grid2";
import IconButton from "@mui/material/IconButton";
import InputAdornment from "@mui/material/InputAdornment";
import InputBase from "@mui/material/InputBase";
import List from "@mui/material/List";
import ListItemButton from "@mui/material/ListItemButton";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import Paper from "@mui/material/Paper";
import Popover from "@mui/material/Popover";
import Stack from "@mui/material/Stack";
import Tab from "@mui/material/Tab";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableRow from "@mui/material/TableRow";
import Tabs from "@mui/material/Tabs";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import {
  ArrowLeft,
  ArrowSquareOut,
  Binoculars,
  CaretDown,
  CaretRight,
  CaretUp,
  Database,
  Info,
  MagnifyingGlass,
  Plus,
  Table as TableIcon,
  X,
} from "@phosphor-icons/react";
import { useParams } from "@tanstack/react-router";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  useCallback,
  useDeferredValue,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { libraryTheme } from "@/theme";
import type { DccType } from "../../../../cfdb-types";
import {
  buildCfdbFileSourceUrl,
  CFDB_PROCESSED_FILE_TYPE,
  CFDB_TO_GOSLING_FILE_TYPE,
  type CfdbFile,
  getCfdbDccSlug,
  getDccAccessionExample,
  getDccShortName,
  getDccSlug,
  isBrowseLibraryProcessableType,
  isBrowseLibraryReadyType,
  isCfdbFileSupported,
  useCfdbDccAssemblies,
  useCfdbDccFileFormats,
  useCfdbDccFiles,
  useCfdbDccs,
  useCfdbFileLookup,
} from "../../../api/cfdb";
import { BANNER_COLORS } from "../../../components/Banner";
import DialogButton from "../../../components/DialogButton";
import DialogHeader from "../../../components/DialogHeader";
import { useSnackbarActions } from "../../../components/Snackbar/useSnackbarStore";
import type { components } from "../../../types/schema";
import plural from "../../../utils/plural";
import { yacConfigured } from "../../profile/api/useYacAccess";
import { useGetProject } from "../../projects/api/useProjects";
import {
  useCreateDatasets,
  useGetProjectDatasetTags,
} from "../api/useDatasets";
import {
  EMPTY_TAG_EDITS,
  fileTags,
  type TagEdits,
  withFetched,
  withPickedFields,
} from "../libraryTags";
import {
  DatasetRow,
  FILE_TABLE_SX,
  FileTableHead,
  MAX_ADD_FILES,
  type SelectedFiles,
  toggleAllInView,
} from "./CfdbFileTable";
import ExploreLibrary, { exploreSummary } from "./ExploreLibrary";
import LibraryStepper, { librarySteps } from "./LibraryStepper";
import TagStrip, { type Tagging } from "./TagStrip";

// Each library's logo, on the images CDN as `dcc-logos/<slug>.webp`.
const dccLogoUrl = (dcc: DccType) =>
  import.meta.env.VITE_CLOUDFRONT_URL
    ? `${import.meta.env.VITE_CLOUDFRONT_URL}/dcc-logos/${getDccSlug(dcc)}.webp`
    : null;

function DccCard({ dcc, onClick }: { dcc: DccType; onClick: () => void }) {
  // A library without a logo yet shows a plain icon instead.
  const [logoFailed, setLogoFailed] = useState(false);
  const logo = logoFailed ? null : dccLogoUrl(dcc);
  const descriptionId = useId();
  return (
    <ButtonBase
      onClick={onClick}
      // Named by the library alone; the description is its description.
      aria-label={dcc.dccName}
      aria-describedby={dcc.dccDescription ? descriptionId : undefined}
      sx={{
        width: "100%",
        textAlign: "left",
        border: "1px solid #CAD5DA",
        borderRadius: "4px",
        overflow: "hidden",
        height: 300,
        display: "flex",
        flexDirection: "column",
        alignItems: "stretch",
        "&:hover": { borderColor: "#212121" },
        "&.Mui-focusVisible": {
          borderColor: "#212121",
          outline: "2px solid #212121",
          outlineOffset: 2,
        },
      }}
    >
      <Box
        sx={{
          height: 181,
          flexShrink: 0,
          borderBottom: "1px solid #CAD5DA",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {logo ? (
          <Box
            component="img"
            src={logo}
            alt=""
            onError={() => setLogoFailed(true)}
            sx={{ width: 238, height: 132, objectFit: "contain" }}
          />
        ) : (
          <Database size={48} color="#8A9EA8" aria-hidden />
        )}
      </Box>
      <Stack sx={{ p: 1.5, flex: 1, minHeight: 0 }} spacing={1}>
        <Stack
          direction="row"
          alignItems="center"
          justifyContent="space-between"
        >
          <Typography
            sx={{
              fontSize: 16,
              fontWeight: 500,
              lineHeight: "24px",
              letterSpacing: "0.16px",
              color: "#212121",
            }}
          >
            {dcc.dccName}
          </Typography>
          <CaretRight size={20} />
        </Stack>
        {dcc.dccDescription && (
          <Typography
            id={descriptionId}
            sx={{
              fontSize: 14,
              lineHeight: "20px",
              letterSpacing: "0.25px",
              color: "#212121",
              overflow: "hidden",
              display: "-webkit-box",
              WebkitLineClamp: 3,
              WebkitBoxOrient: "vertical",
            }}
          >
            {dcc.dccDescription}
          </Typography>
        )}
      </Stack>
    </ButtonBase>
  );
}

type FilterOption = string | { value: string; label: string };

function getOptionValue(opt: FilterOption): string {
  return typeof opt === "string" ? opt : opt.value;
}

function getOptionLabel(opt: FilterOption): string {
  return typeof opt === "string" ? opt : opt.label;
}

function FilterDropdown({
  label,
  options,
  selected,
  onApply,
}: {
  label: string;
  options: FilterOption[];
  selected: Set<string>;
  onApply: (values: Set<string>) => void;
}) {
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const [pending, setPending] = useState<Set<string>>(new Set());

  const handleOpen = useCallback(
    (event: React.MouseEvent<HTMLElement>) => {
      setPending(new Set(selected));
      setAnchorEl(event.currentTarget);
    },
    [selected],
  );

  const handleClose = useCallback(() => setAnchorEl(null), []);

  const handleToggle = useCallback((value: string) => {
    setPending((prev) => {
      const next = new Set(prev);
      if (next.has(value)) {
        next.delete(value);
      } else {
        next.add(value);
      }
      return next;
    });
  }, []);

  const handleApply = useCallback(() => {
    onApply(pending);
    setAnchorEl(null);
  }, [onApply, pending]);

  const handleClear = useCallback(() => {
    setPending(new Set());
  }, []);

  const open = Boolean(anchorEl);
  const hasSelection = selected.size > 0;
  const disabled = options.length === 0;

  return (
    <>
      <Button
        onClick={handleOpen}
        disabled={disabled}
        endIcon={<CaretDown size={14} />}
        sx={{
          bgcolor: hasSelection ? "primary.main" : "grey.100",
          color: hasSelection ? "primary.contrastText" : "text.primary",
          border: "1px solid #C8CCCE",
          borderRadius: "4px",
          px: 1,
          py: 0.5,
          fontSize: 12,
          letterSpacing: "0.1px",
          minWidth: 0,
          "&:hover": {
            bgcolor: hasSelection ? "primary.dark" : "grey.200",
          },
        }}
      >
        {label}
        {hasSelection ? ` (${selected.size})` : ""}
      </Button>
      <Popover
        open={open}
        anchorEl={anchorEl}
        onClose={handleClose}
        anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
        transformOrigin={{ vertical: "top", horizontal: "left" }}
        slotProps={{
          paper: {
            sx: {
              borderRadius: "8px",
              border: "1px solid #D6D4D8",
              boxShadow:
                "0px 12px 16px -4px rgba(10,13,18,0.08), 0px 4px 6px -2px rgba(10,13,18,0.03)",
              minWidth: 200,
              maxHeight: 320,
            },
          },
        }}
      >
        <Paper elevation={0} sx={{ px: 1, py: 1 }}>
          <Typography
            sx={{
              fontSize: 14,
              fontWeight: 500,
              letterSpacing: "0.28px",
              px: 1,
              py: 0.5,
            }}
          >
            Filter by {label}
          </Typography>
          <List dense disablePadding sx={{ maxHeight: 200, overflow: "auto" }}>
            {options.map((opt) => {
              const value = getOptionValue(opt);
              const optLabel = getOptionLabel(opt);
              return (
                <ListItemButton
                  key={value}
                  onClick={() => handleToggle(value)}
                  dense
                  sx={{ px: 0.5, py: 0.25 }}
                >
                  <ListItemIcon sx={{ minWidth: 32 }}>
                    <Checkbox
                      size="small"
                      checked={pending.has(value)}
                      disableRipple
                      sx={{ p: 0.5 }}
                    />
                  </ListItemIcon>
                  <ListItemText
                    primary={optLabel}
                    slotProps={{
                      primary: {
                        sx: { fontSize: 14, letterSpacing: "0.25px" },
                      },
                    }}
                  />
                </ListItemButton>
              );
            })}
          </List>
          <Stack
            direction="row"
            spacing={1}
            justifyContent="center"
            sx={{ pt: 0.5 }}
          >
            <Button onClick={handleClear} sx={{ color: "black" }}>
              Clear All
            </Button>
            <Button
              onClick={handleApply}
              variant="contained"
              sx={{ borderRadius: "8px", px: 3 }}
            >
              Apply
            </Button>
          </Stack>
        </Paper>
      </Popover>
    </>
  );
}

function DccDetailView({
  dcc,
  selected,
  setSelected,
  tagging,
}: {
  dcc: DccType;
  selected: SelectedFiles;
  setSelected: React.Dispatch<React.SetStateAction<SelectedFiles>>;
  tagging: Tagging;
}) {
  const [searchQuery, setSearchQuery] = useState("");
  const [assemblyFilters, setAssemblyFilters] = useState<Set<string>>(
    new Set(),
  );
  const [fileFormatFilters, setFileFormatFilters] = useState<Set<string>>(
    new Set(),
  );

  // Defer filter inputs from the heavy table+query work below: the input
  // controls themselves re-render synchronously on every keystroke / click
  // (keeping the UI responsive), while the cfdb query and the table only
  // re-render once React has time. The user sees their keystrokes land
  // instantly; the network call fires once typing pauses.
  const deferredSearch = useDeferredValue(searchQuery);
  const deferredAssemblyFilters = useDeferredValue(assemblyFilters);
  const deferredFileFormatFilters = useDeferredValue(fileFormatFilters);

  // Server-side filters are still applied via cfdb's GraphQL (assembly,
  // file format) because those are categorical and cheap to filter
  // upstream. Text search runs client-side instead — cfdb's filename
  // filter is too strict (no substring / case-insensitive matching).
  const apiFilters = useMemo(
    () => ({
      assemblies: Array.from(deferredAssemblyFilters),
      fileFormatNames: Array.from(deferredFileFormatFilters),
    }),
    [deferredAssemblyFilters, deferredFileFormatFilters],
  );

  const {
    data: dccFilesData,
    isLoading: isDccFilesLoading,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
  } = useCfdbDccFiles(dcc.dccName, apiFilters);
  const allFiles = useMemo(
    () => dccFilesData?.pages.flatMap((p) => p.items) ?? [],
    [dccFilesData],
  );
  const { data: assemblies = [] } = useCfdbDccAssemblies(dcc.dccName);
  const { data: fileFormats = [] } = useCfdbDccFileFormats(dcc.dccName);

  const fileFormatOptions = useMemo(
    () => fileFormats.map((name) => ({ value: name, label: name })),
    [fileFormats],
  );

  // Dataset ID lookup goes through the server: cfdb caps `pageSize` at
  // 500 (see `DCC_FILES_PAGE_SIZE` in api/cfdb.ts), so client-side
  // filtering against `allFiles` couldn't find IDs outside the first
  // page. The lookup query ORs `accessionId` and `collections.accessionId`
  // inputs so it matches whether the user pastes a file accession
  // (`ENCFF525XQX`) or a collection/experiment accession (`ENCSR918ZSJ`).
  const hasSearch = deferredSearch.trim().length > 0;
  const { data: lookupFiles = [], isLoading: isLookupLoading } =
    useCfdbFileLookup(dcc.dccName, deferredSearch);

  const files = hasSearch ? lookupFiles : allFiles;
  const isLoading = hasSearch ? isLookupLoading : isDccFilesLoading;

  // Virtualize the table so only rows in (or near) the viewport are
  // mounted. Some DCCs are hundreds of thousands of files (~230k for
  // ENCODE), so both virtualization and paginated fetching are required
  // to keep the scroll responsive.
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  // Each row is two stacked lines of text + a checkbox + small padding.
  // 56px is empirically close; the virtualizer measures the real height
  // after first render and re-positions automatically.
  const ROW_HEIGHT_PX = 56;
  const rowVirtualizer = useVirtualizer({
    count: files.length,
    getScrollElement: () => scrollContainerRef.current,
    estimateSize: () => ROW_HEIGHT_PX,
    // Render a few rows above and below the viewport so fast scrolls don't
    // flash empty space.
    overscan: 8,
  });
  const virtualRows = rowVirtualizer.getVirtualItems();
  const totalHeight = rowVirtualizer.getTotalSize();
  const paddingTop = virtualRows.length > 0 ? virtualRows[0].start : 0;
  const paddingBottom =
    virtualRows.length > 0
      ? totalHeight - virtualRows[virtualRows.length - 1].end
      : 0;

  // Trigger the next page when the virtualizer nears the bottom of the
  // currently-loaded rows. Only paginates the unfiltered DCC listing —
  // the lookup query already narrows to a small candidate set, so we
  // don't paginate that path. The `NEXT_PAGE_TRIGGER_OFFSET` gives cfdb
  // some headroom to respond before the user actually reaches the end,
  // so the scroll stays smooth.
  const NEXT_PAGE_TRIGGER_OFFSET = 20;
  const lastVirtualRow = virtualRows[virtualRows.length - 1];
  useEffect(() => {
    if (hasSearch || !hasNextPage || isFetchingNextPage) return;
    if (!lastVirtualRow) return;
    if (lastVirtualRow.index >= allFiles.length - NEXT_PAGE_TRIGGER_OFFSET) {
      fetchNextPage();
    }
  }, [
    hasSearch,
    hasNextPage,
    isFetchingNextPage,
    lastVirtualRow,
    allFiles.length,
    fetchNextPage,
  ]);

  // Only rows whose format maps to a Browse-Library-supported Gosling
  // file_type are selectable; everything else is shown but disabled.
  const selectableFiles = useMemo(
    () => files.filter(isCfdbFileSupported),
    [files],
  );
  const selectableIds = useMemo(
    () => new Set(selectableFiles.map((f) => f.localId)),
    [selectableFiles],
  );

  const { toastInfo } = useSnackbarActions();
  const atLimit = selected.size >= MAX_ADD_FILES;

  const handleToggle = useCallback(
    (file: CfdbFile) => {
      // Defensive: ignore toggles on unsupported rows even if a future
      // call site forgets to gate the click.
      if (!selectableIds.has(file.localId)) return;
      setSelected((prev) => {
        const next = new Map(prev);
        if (next.has(file.localId)) {
          next.delete(file.localId);
        } else if (next.size < MAX_ADD_FILES) {
          next.set(file.localId, file);
        }
        return next;
      });
    },
    [selectableIds, setSelected],
  );

  const handleToggleAll = useCallback(() => {
    const { next, leftOut } = toggleAllInView(
      selected,
      selectableFiles.map((f): [string, CfdbFile] => [f.localId, f]),
    );
    setSelected(next);
    if (leftOut > 0) {
      toastInfo(
        `You can add up to ${MAX_ADD_FILES} files at a time; ${plural(leftOut, "file")} ${leftOut === 1 ? "wasn't" : "weren't"} selected.`,
      );
    }
  }, [selectableFiles, selected, setSelected, toastInfo]);

  // The header checkbox shows the rows in view, not picks under other filters.
  const selectedInView = useMemo(
    () => selectableFiles.filter((f) => selected.has(f.localId)).length,
    [selectableFiles, selected],
  );

  // Quick Dataset ID Lookup card is collapsible — starts open so the
  // search input is discoverable, but the user can hide it to give the
  // table more vertical space.
  const [lookupOpen, setLookupOpen] = useState(true);

  // Description column supports inline row expansion — collapsed shows
  // clamped text with a "Show More" button; expanded shows the full
  // description. `useVirtualizer`'s `measureElement` picks up the new
  // row height automatically.
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const handleToggleExpanded = useCallback((id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }, []);

  const handleReset = useCallback(() => {
    setAssemblyFilters(new Set());
    setFileFormatFilters(new Set());
    setSearchQuery("");
  }, []);

  const hasActiveFilters =
    assemblyFilters.size > 0 || fileFormatFilters.size > 0 || !!searchQuery;

  return (
    <Stack sx={{ height: "100%" }}>
      <Box sx={{ flex: 1, overflow: "auto", px: 3, pt: 1 }}>
        <Box
          sx={{
            bgcolor: "grey.100",
            border: "1px solid #CAD5DA",
            borderRadius: "4px",
            p: 2,
            mb: 2,
          }}
        >
          <Stack
            component="button"
            type="button"
            onClick={() => setLookupOpen((v) => !v)}
            direction="row"
            alignItems="center"
            justifyContent="space-between"
            aria-expanded={lookupOpen}
            aria-controls="quick-lookup-content"
            sx={{
              width: "100%",
              background: "none",
              border: "none",
              p: 0,
              cursor: "pointer",
              // Only add the header→content gap when the section is
              // open — a collapsed header shouldn't drag a phantom
              // margin along with it.
              mb: lookupOpen ? 1.5 : 0,
            }}
          >
            <Typography
              sx={{
                fontSize: 14,
                fontWeight: 500,
                letterSpacing: "0.1px",
                color: "#010101",
              }}
            >
              Quick Dataset ID Lookup
            </Typography>
            {lookupOpen ? <CaretUp size={20} /> : <CaretDown size={20} />}
          </Stack>
          <Collapse in={lookupOpen} timeout="auto" unmountOnExit>
            <Box id="quick-lookup-content">
              <InputBase
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                fullWidth
                placeholder={(() => {
                  const ex = getDccAccessionExample(dcc);
                  return ex
                    ? `Enter file or experiment accession (e.g. ${ex.file} or ${ex.collection})`
                    : "Enter file or experiment accession";
                })()}
                startAdornment={
                  <InputAdornment position="start">
                    <MagnifyingGlass size={20} />
                  </InputAdornment>
                }
                sx={{
                  bgcolor: "white",
                  border: "1px solid #C8CCCE",
                  borderRadius: "4px",
                  px: 1,
                  py: 0.5,
                  fontSize: 14,
                  mb: 1.5,
                }}
              />
              <Box sx={{ height: "1px", bgcolor: "#CAD5DA", mb: 2 }} />
              <Box>
                {/* Icon sits on the same row as the title so it's centered
                    with the first line rather than the entire text block. */}
                <Stack direction="row" spacing={1} alignItems="center">
                  <Info size={20} color="#4E5A63" style={{ flexShrink: 0 }} />
                  <Typography
                    sx={{ fontSize: 13, fontWeight: 500, color: "#010101" }}
                  >
                    Don't know the dataset ID? Want more advanced filtering?
                  </Typography>
                </Stack>
                <Typography
                  sx={{
                    fontSize: 13,
                    color: "#4E5A63",
                    pl: "28px",
                    mt: "4px",
                  }}
                >
                  Use the quick filters below to explore datasets with filters,
                  or visit the {getDccShortName(dcc)} Portal for advanced search
                  capabilities.
                </Typography>
                {dcc.dccUrl && (
                  <Button
                    component="a"
                    href={dcc.dccUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    endIcon={<ArrowSquareOut size={16} />}
                    sx={{
                      ml: "28px",
                      mt: 1.5,
                      bgcolor: "white",
                      border: "1px solid #C8CCCE",
                      borderRadius: "10px",
                      color: "#0A0A0A",
                      fontSize: 13,
                      fontWeight: 500,
                      textTransform: "none",
                      px: 2,
                      py: 1,
                      "&:hover": { bgcolor: "#F5F7FA" },
                    }}
                  >
                    Open {getDccShortName(dcc)} Portal
                  </Button>
                )}
              </Box>
            </Box>
          </Collapse>
        </Box>

        <Stack direction="row" spacing={0.5} sx={{ mb: 2 }} alignItems="center">
          <FilterDropdown
            label="Assembly"
            options={assemblies}
            selected={assemblyFilters}
            onApply={setAssemblyFilters}
          />
          <FilterDropdown
            label="File Type"
            options={fileFormatOptions}
            selected={fileFormatFilters}
            onApply={setFileFormatFilters}
          />
          {hasActiveFilters && (
            <Typography
              component="button"
              onClick={handleReset}
              sx={{
                fontSize: 12,
                color: "#657681",
                cursor: "pointer",
                background: "none",
                border: "none",
                p: 0,
                px: 1,
              }}
            >
              Reset
            </Typography>
          )}
        </Stack>

        <Box sx={{ mb: 2 }}>
          <TagStrip files={[...selected.values()]} tagging={tagging} />
        </Box>

        {isLoading ? (
          <Stack alignItems="center" py={4}>
            <CircularProgress />
          </Stack>
        ) : (
          <TableContainer
            ref={scrollContainerRef}
            // minHeight keeps the container from collapsing onto a
            // single row — otherwise the horizontal scrollbar sits
            // flush with the row and can clip the accession-ID line
            // underneath. Reserves gutter for the scrollbar too, so
            // the bottom edge doesn't jump when it appears/disappears.
            sx={{
              minHeight: 240,
              maxHeight: 600,
              overflow: "auto",
              scrollbarGutter: "stable",
            }}
          >
            {/* Table is wider than the modal — the extra columns
                (Assay Type / Target / Collections / Description) push
                the layout past the viewport, so horizontal scroll is
                expected here. */}
            <Table size="small" stickyHeader sx={FILE_TABLE_SX}>
              <FileTableHead
                selectableCount={selectableFiles.length}
                selectedCount={selectedInView}
                onToggleAll={handleToggleAll}
              />
              <TableBody>
                {/* Top spacer keeps the virtualized rows positioned at the
                    correct scroll offset without abandoning <tr> semantics. */}
                {paddingTop > 0 && (
                  <TableRow style={{ height: paddingTop }} aria-hidden="true">
                    <TableCell colSpan={10} sx={{ p: 0, border: 0 }} />
                  </TableRow>
                )}
                {virtualRows.map((virtualRow) => {
                  const file = files[virtualRow.index];
                  return (
                    <DatasetRow
                      key={file.localId}
                      file={file}
                      selected={selected.has(file.localId)}
                      // At the limit, only already-ticked rows can change.
                      disabled={
                        !selectableIds.has(file.localId) ||
                        (atLimit && !selected.has(file.localId))
                      }
                      expanded={expandedIds.has(file.localId)}
                      onToggle={handleToggle}
                      onToggleExpanded={handleToggleExpanded}
                      measureRef={rowVirtualizer.measureElement}
                      dataIndex={virtualRow.index}
                      tagEdits={tagging.edits}
                    />
                  );
                })}
                {paddingBottom > 0 && (
                  <TableRow
                    style={{ height: paddingBottom }}
                    aria-hidden="true"
                  >
                    <TableCell colSpan={10} sx={{ p: 0, border: 0 }} />
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Box>
    </Stack>
  );
}

// One dataset as the bulk-add endpoint accepts it.
type NewDataset = components["schemas"]["DatasetsBulkIn"]["datasets"][number];

function AddToWorkspaceButton({
  projectId,
  selected,
  tagEdits,
  onDone,
}: {
  projectId: string;
  selected: SelectedFiles;
  tagEdits: TagEdits;
  onDone: () => void;
}) {
  const { mutateAsync: createDatasets } = useCreateDatasets();
  const [adding, setAdding] = useState(false);
  const { toastError } = useSnackbarActions();
  // The workspace's page has already loaded it, so the name is cached.
  const { data: workspace } = useGetProject(projectId);

  const handleAdd = useCallback(async () => {
    if (!projectId || selected.size === 0) return;

    const buildDataset = (file: CfdbFile): NewDataset | null => {
      // Dataset names are capped at 100 characters; one longer filename
      // would otherwise fail the whole add.
      const name = file.filename.slice(0, 100);
      const assembly =
        (file.genomeAssembly as
          | "hg38"
          | "hg19"
          | "hg18"
          | "hg17"
          | "hg16"
          | "mm10"
          | "mm9"
          | "unknown") ?? "unknown";
      const tags = fileTags(file, tagEdits);

      // TSV format ID
      const isTsv = file.fileFormat?.id === "format:3475";
      // CSV format ID
      const isCsv = file.fileFormat?.id === "format:3752";

      if (isTsv || isCsv) {
        return {
          name,
          source_url: buildCfdbFileSourceUrl(file),
          data_type: "csv",
          assembly,
          tags,
          file_type: "csv" as const,
          separator: isTsv ? "\t" : ",",
          headers: true,
          // CFDB doesn't expose column metadata; the user fills this in
          // later from the dataset edit screen.
          data_column: [] as [
            string,
            "nominal" | "quantitative" | "chromosome" | "genomic" | "key",
          ][],
        };
      }

      // Only Browse-Library-supported file_types reach the API. Selection
      // is gated in the UI by `isCfdbFileSupported`, so the `return null`
      // below is just a type-safe backstop — at runtime it shouldn't fire.
      const goslingType =
        file.fileFormat?.id && CFDB_TO_GOSLING_FILE_TYPE[file.fileFormat.id];

      if (goslingType && isBrowseLibraryReadyType(goslingType)) {
        return {
          name,
          source_url: buildCfdbFileSourceUrl(file),
          data_type: goslingType,
          assembly,
          tags,
          file_type: goslingType,
        };
      }

      if (goslingType && isBrowseLibraryProcessableType(goslingType)) {
        // Processable types: send DCC + ID so the backend derives
        // source_url and flags the row for cfdb processing. index_url
        // is intentionally omitted — cfdb generates it.
        //
        // We persist the POST-processed file_type (e.g. bigbed → bed,
        // sam → bam) so Gosling reads the right thing once the cfdb
        // artifact lands. The cfdb URL still references the original
        // input file via cfdb_id.
        const processedType =
          CFDB_PROCESSED_FILE_TYPE[goslingType] ?? goslingType;
        // The processed type comes from a lookup table as a plain string;
        // the backend validates it against the dataset union.
        return {
          name,
          data_type: processedType,
          assembly,
          tags,
          file_type: processedType,
          cfdb_dcc: getCfdbDccSlug(file),
          cfdb_id: file.localId,
        } as NewDataset;
      }

      return null;
    };

    // Picked library fields still loading for some files are fetched now,
    // so those files aren't added without their tags.
    let files: CfdbFile[];
    try {
      files = await withPickedFields(Array.from(selected.values()), tagEdits);
    } catch {
      toastError("Couldn’t load the selected files’ tags. Try again.");
      return;
    }

    const datasets = files
      .map(buildDataset)
      .filter((dataset) => dataset !== null);
    if (datasets.length === 0) {
      // Selection is gated on supported formats, so this is a backstop.
      toastError("None of the selected files can be added to a workspace.");
      return;
    }

    // One request, all or none: the server skips files already in the
    // workspace, so retrying after a failure can't duplicate anything.
    try {
      await createDatasets({
        // Library files have always been added as Gosling data sources.
        body: {
          workspace_uuid: projectId,
          tool: "gosling",
          datasets,
        },
      });
    } catch {
      return; // The hook's error toast says what happened.
    }
    onDone();
  }, [projectId, selected, tagEdits, createDatasets, onDone, toastError]);

  // Disabled from the click until the add finishes, so a second click
  // can't start another add.
  const handleAddOnce = useCallback(async () => {
    setAdding(true);
    try {
      await handleAdd();
    } finally {
      setAdding(false);
    }
  }, [handleAdd]);

  return (
    <Button
      onClick={handleAddOnce}
      disabled={!projectId || selected.size === 0 || adding}
      startIcon={<Plus size={20} />}
      variant="contained"
      disableElevation
      sx={{
        borderRadius: "8px",
        px: 2,
        py: 1.25,
        // A long workspace name ends in "…" rather than widening the bar.
        maxWidth: 400,
      }}
    >
      <Box
        component="span"
        sx={{
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
        }}
      >
        Add to {workspace?.name ?? "Workspace"}
      </Box>
    </Button>
  );
}

type LibraryTab = "browse" | "explore";

// Ties each tab's content to its tab for screen readers; no tabs, no panels.
function panelProps(tab: LibraryTab) {
  return yacConfigured
    ? {
        role: "tabpanel",
        id: `library-panel-${tab}`,
        "aria-labelledby": `library-tab-${tab}`,
      }
    : {};
}

const BACK_LINK_SX = {
  color: "#657681",
  fontSize: 14,
  cursor: "pointer",
  lineHeight: "20px",
  letterSpacing: "0.25px",
  mb: 1,
  background: "none",
  border: "none",
  p: 0,
  alignSelf: "flex-start",
  "&:hover": { color: "#4E5A63" },
} as const;

function LibraryHeader({
  dcc,
  backLabel,
  onBack,
  onClose,
  tab,
  onTabChange,
}: {
  dcc: DccType;
  backLabel: string;
  onBack: () => void;
  // Full screen has no backdrop to click, so close is a visible button.
  onClose: () => void;
  tab: LibraryTab;
  onTabChange: (tab: LibraryTab) => void;
}) {
  return (
    <Stack sx={{ px: 3, pt: 1 }}>
      <Stack
        direction="row"
        justifyContent="space-between"
        alignItems="flex-start"
      >
        <Stack
          component="button"
          type="button"
          direction="row"
          alignItems="center"
          spacing={0.5}
          onClick={onBack}
          sx={BACK_LINK_SX}
        >
          <ArrowLeft size={14} />
          <span>{backLabel}</span>
        </Stack>
        <IconButton aria-label="Close" onClick={onClose} size="small">
          <X size={20} />
        </IconButton>
      </Stack>
      {/* The description sits in a tooltip, leaving the room to the files. */}
      <Stack direction="row" alignItems="center" spacing={0.5} sx={{ mb: 2 }}>
        <Typography
          variant="h5"
          sx={{ fontSize: 22, fontWeight: 500, lineHeight: "28px" }}
        >
          {dcc.dccName}
        </Typography>
        {dcc.dccDescription && (
          <Tooltip title={dcc.dccDescription} describeChild>
            <IconButton
              aria-label={`About ${dcc.dccName}`}
              size="small"
              sx={{ color: "#4E5A63" }}
            >
              <Info size={20} />
            </IconButton>
          </Tooltip>
        )}
      </Stack>
      {/* Explore needs the YAC service; without it there's only Browse. */}
      {yacConfigured && (
        <Tabs
          value={tab}
          onChange={(_, value: LibraryTab) => onTabChange(value)}
          sx={{ mb: 2, borderBottom: "1px solid #CAD5DA" }}
        >
          <Tab
            value="browse"
            id="library-tab-browse"
            aria-controls="library-panel-browse"
            label="Browse"
            icon={<TableIcon size={16} />}
            iconPosition="start"
            sx={{ textTransform: "none", minHeight: 48 }}
          />
          <Tab
            value="explore"
            id="library-tab-explore"
            aria-controls="library-panel-explore"
            label={
              <Stack direction="row" spacing={1} alignItems="center">
                <span>Explore</span>
                <Chip label="Beta" size="small" variant="outlined" />
              </Stack>
            }
            icon={<Binoculars size={16} />}
            iconPosition="start"
            sx={{ textTransform: "none", minHeight: 48 }}
          />
        </Tabs>
      )}
    </Stack>
  );
}

// The library's warning colour, for the bar's "too many files" line.
const WARNING_SX = {
  fontSize: 11,
  fontWeight: 500,
  lineHeight: "16px",
  letterSpacing: "0.55px",
  color: BANNER_COLORS.libraryWarning,
} as const;

export default function BrowseLibraryButton({
  buttonProps,
}: {
  buttonProps?: Partial<ButtonProps>;
} = {}) {
  const [open, setOpen] = useState(false);
  const [selectedDcc, setSelectedDcc] = useState<DccType | null>(null);
  // One selection per tab, so switching tabs neither mixes nor loses them,
  // and tag changes to go with each.
  const [browseSelected, setBrowseSelected] = useState<SelectedFiles>(
    new Map(),
  );
  const [exploreSelected, setExploreSelected] = useState<SelectedFiles>(
    new Map(),
  );
  const [browseTagEdits, setBrowseTagEdits] = useState(EMPTY_TAG_EDITS);
  const [exploreTagEdits, setExploreTagEdits] = useState(EMPTY_TAG_EDITS);
  // The library opens from a workspace page and adds to that workspace.
  const { projectId = "" } = useParams({ strict: false });
  const { data: workspaceTags = [] } = useGetProjectDatasetTags(projectId);
  const [tab, setTab] = useState<LibraryTab>("browse");
  // The files to select from, copied when Continue is clicked; null while
  // finding. A copy, so a late update from the chat can't change the list.
  const [selectingIds, setSelectingIds] = useState<string[] | null>(null);
  // The files Explore's filters leave, or null while no filter reaches them.
  const [exploreFileIds, setExploreFileIds] = useState<string[] | null>(null);
  // Mounted on first visit and kept, so switching tabs keeps the chat.
  const [exploreOpened, setExploreOpened] = useState(false);
  // Whether a message was sent in Explore: only then is there a
  // conversation that leaving would throw away.
  const [hasConversation, setHasConversation] = useState(false);
  // Leaving a library throws its Explore conversation away; this holds the
  // leave waiting for the user to confirm.
  const [pendingLeave, setPendingLeave] = useState<(() => void) | null>(null);
  const { data: dccs, isLoading } = useCfdbDccs();
  const selected = tab === "browse" ? browseSelected : exploreSelected;
  const tagEdits = tab === "browse" ? browseTagEdits : exploreTagEdits;
  const updateSelected =
    (setSelected: React.Dispatch<React.SetStateAction<SelectedFiles>>) =>
    (fetched: CfdbFile[]) =>
      setSelected((prev) => withFetched(prev, fetched));

  const resetLibrary = useCallback(() => {
    setBrowseSelected(new Map());
    setExploreSelected(new Map());
    setBrowseTagEdits(EMPTY_TAG_EDITS);
    setExploreTagEdits(EMPTY_TAG_EDITS);
    setTab("browse");
    setSelectingIds(null);
    setExploreFileIds(null);
    setExploreOpened(false);
    setHasConversation(false);
  }, []);

  const handleClose = useCallback(() => {
    setSelectedDcc(null);
    resetLibrary();
  }, [resetLibrary]);

  const handleAddDone = useCallback(() => {
    setSelectedDcc(null);
    resetLibrary();
    setOpen(false);
  }, [resetLibrary]);

  const handleTabChange = useCallback((value: LibraryTab) => {
    setTab(value);
    if (value === "explore") setExploreOpened(true);
  }, []);

  const leaveLibrary = (leave: () => void) =>
    hasConversation ? setPendingLeave(() => leave) : leave();
  const backToCatalogs = () => {
    setSelectedDcc(null);
    resetLibrary();
  };
  const closeLibrary = () => {
    handleClose();
    setOpen(false);
  };

  const selecting = tab === "browse" || selectingIds !== null;
  const summary = exploreSummary(exploreFileIds);

  const steps = librarySteps({
    tab,
    selectingIds,
    exploreFileIds,
    selectedCount: selected.size,
  });

  let actionButtons: React.ReactNode;
  if (selectedDcc) {
    actionButtons = (
      <Stack spacing={0.5} sx={{ flex: 1, minWidth: 0 }}>
        {!selecting && summary.warning && (
          <Typography sx={WARNING_SX}>{summary.warning}</Typography>
        )}
        <Stack
          direction="row"
          alignItems="center"
          justifyContent="space-between"
          spacing={8}
        >
          <LibraryStepper steps={steps} />
          {selecting ? (
            <AddToWorkspaceButton
              projectId={projectId}
              selected={selected}
              tagEdits={tagEdits}
              onDone={handleAddDone}
            />
          ) : (
            <Button
              variant="contained"
              disabled={!summary.canContinue}
              onClick={() => setSelectingIds(exploreFileIds)}
              // Sized like the Add button that takes its place.
              sx={{ px: 2, py: 1.25, borderRadius: "8px", flexShrink: 0 }}
            >
              Continue to Select Files
            </Button>
          )}
        </Stack>
      </Stack>
    );
  }

  return (
    <DialogButton
      open={open}
      dialogTheme={libraryTheme}
      setOpen={setOpen}
      text={{
        button: "Browse Library",
        title: "Browse Data Library",
      }}
      isForm={false}
      onClose={handleClose}
      fullScreen={!!selectedDcc}
      // The chat's inputs cancel edits with Escape without stopping it, and
      // closing throws away the conversation, from either tab.
      disableEscapeKeyDown={!!selectedDcc && exploreOpened}
      // A library draws its own header: its name and a close button.
      hideHeader={!!selectedDcc}
      closeButtonProps={selectedDcc ? { sx: { display: "none" } } : undefined}
      actionButtons={actionButtons}
      buttonProps={{
        startIcon: <Database size={20} />,
        sx: { border: "1px solid #C8CCCE", borderRadius: "8px" },
        ...buttonProps,
      }}
    >
      {selectedDcc ? (
        <Stack sx={{ height: "100%" }}>
          <LibraryHeader
            dcc={selectedDcc}
            backLabel={
              tab === "explore" && selectingIds !== null
                ? "Back to Explore"
                : "Back to Data Catalogs"
            }
            onBack={() => {
              if (tab === "explore" && selectingIds !== null) {
                setExploreSelected(new Map());
                setExploreTagEdits(EMPTY_TAG_EDITS);
                setSelectingIds(null);
              } else {
                leaveLibrary(backToCatalogs);
              }
            }}
            onClose={() => leaveLibrary(closeLibrary)}
            tab={tab}
            onTabChange={handleTabChange}
          />
          <Box
            {...panelProps("browse")}
            sx={{ display: tab === "browse" ? "block" : "none" }}
          >
            <DccDetailView
              dcc={selectedDcc}
              selected={browseSelected}
              setSelected={setBrowseSelected}
              tagging={{
                edits: browseTagEdits,
                onChange: setBrowseTagEdits,
                workspaceTags,
                onFilesChange: updateSelected(setBrowseSelected),
              }}
            />
          </Box>
          {/* Always there, so the Explore tab's aria-controls has a target;
              its contents load on the first visit. */}
          <Box
            {...panelProps("explore")}
            sx={{
              display: tab === "explore" ? "flex" : "none",
              flexDirection: "column",
              flex: 1,
              // Let it shrink to the space left, so the chat scrolls inside
              // itself instead of growing the whole dialog.
              minHeight: 0,
              px: 3,
            }}
          >
            {exploreOpened && (
              <ExploreLibrary
                dcc={selectedDcc}
                selectingIds={selectingIds}
                onFileIdsChange={setExploreFileIds}
                onConversationChange={setHasConversation}
                selected={exploreSelected}
                setSelected={setExploreSelected}
                tagging={{
                  edits: exploreTagEdits,
                  onChange: setExploreTagEdits,
                  workspaceTags,
                  onFilesChange: updateSelected(setExploreSelected),
                }}
              />
            )}
          </Box>
          <Dialog
            open={pendingLeave !== null}
            onClose={() => setPendingLeave(null)}
          >
            <DialogHeader size="small" onClose={() => setPendingLeave(null)}>
              Leave this library?
            </DialogHeader>
            <DialogContent>
              <DialogContentText>
                Your Explore conversation and charts will be lost.
              </DialogContentText>
            </DialogContent>
            <DialogActions>
              <Button onClick={() => setPendingLeave(null)}>Stay</Button>
              <Button
                variant="contained"
                onClick={() => {
                  pendingLeave?.();
                  setPendingLeave(null);
                }}
              >
                Leave
              </Button>
            </DialogActions>
          </Dialog>
        </Stack>
      ) : (
        <Box sx={{ mt: 2 }}>
          {isLoading && (
            <Stack alignItems="center" py={4}>
              <CircularProgress />
            </Stack>
          )}
          {dccs && (
            <Grid container spacing={3}>
              {dccs.map((dcc) => (
                <Grid key={dcc.id} size={6}>
                  <DccCard dcc={dcc} onClick={() => setSelectedDcc(dcc)} />
                </Grid>
              ))}
            </Grid>
          )}
          {dccs?.length === 0 && (
            <Typography variant="body2" color="text.secondary" sx={{ p: 2 }}>
              No data sources found.
            </Typography>
          )}
        </Box>
      )}
    </DialogButton>
  );
}
