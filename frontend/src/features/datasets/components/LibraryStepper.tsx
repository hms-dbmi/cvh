import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { visuallyHidden } from "@mui/utils";
import { Check } from "@phosphor-icons/react";
import { CVH_DARK_GREY } from "../../../theme";
import plural from "../../../utils/plural";
import { MAX_ADD_FILES } from "./CfdbFileTable";
import { exploreSummary } from "./ExploreLibrary";

type StepState = "done" | "active" | "todo";
type LibraryStep = { label: string; state: StepState; detail: string | null };

// Where an add from the library is up to, in either tab.
type LibraryProgress = {
  tab: "browse" | "explore";
  // The files copied at Explore's Continue; null while finding.
  selectingIds: string[] | null;
  // The files Explore's filters leave; null until a filter reaches them.
  exploreFileIds: string[] | null;
  selectedCount: number;
};

/**
 * The steps of an add. Browse lists files at once, so it has no step for
 * finding them; Explore finds them in the chat, until Continue copies the
 * matches to select from.
 */
export function librarySteps({
  tab,
  selectingIds,
  exploreFileIds,
  selectedCount,
}: LibraryProgress): LibraryStep[] {
  const selecting = tab === "browse" || selectingIds !== null;
  const picked = selectedCount > 0;
  const find: LibraryStep[] =
    tab === "explore"
      ? [
          {
            label: "Find files",
            state: selecting ? "done" : "active",
            detail: exploreSummary(selectingIds ?? exploreFileIds).label,
          },
        ]
      : [];
  return [
    { label: "Choose library", state: "done", detail: null },
    ...find,
    {
      label: "Select files",
      state: !selecting ? "todo" : picked ? "done" : "active",
      detail: selecting ? `${plural(selectedCount, "Dataset")} Selected` : null,
    },
    {
      label: "Add to workspace",
      state: selecting && picked ? "active" : "todo",
      detail: null,
    },
  ];
}

const CAPTION_SX = {
  fontSize: 11,
  fontWeight: 500,
  lineHeight: "16px",
  letterSpacing: "0.55px",
  whiteSpace: "nowrap",
} as const;

/**
 * Where an add from the Data Library is up to: choose a library, find
 * files (Explore only), select them, add them. A step's state is what the user has done,
 * not which screen is open.
 */
export default function LibraryStepper({ steps }: { steps: LibraryStep[] }) {
  return (
    <Stack
      component="ol"
      aria-label="Adding from the Data Library"
      direction="row"
      spacing={1.5}
      // About half the bar, as designed, so the connectors stay short.
      sx={{
        flex: 1,
        minWidth: 0,
        maxWidth: 640,
        m: 0,
        p: 0,
        py: 1,
        listStyle: "none",
      }}
    >
      {steps.map((step, i) => {
        const last = i === steps.length - 1;
        const reached = step.state !== "todo";
        return (
          <Stack
            key={step.label}
            component="li"
            direction="row"
            spacing={1}
            aria-current={step.state === "active" ? "step" : undefined}
            // Room for a detail line under every step, so the bar keeps its
            // height whether or not one shows.
            sx={{ flex: last ? "0 0 auto" : 1, minWidth: 0, minHeight: 40 }}
          >
            <Box
              sx={{
                width: 24,
                height: 24,
                flexShrink: 0,
                borderRadius: "12px",
                bgcolor: reached ? CVH_DARK_GREY : "grey.400",
                color: "common.white",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                ...CAPTION_SX,
              }}
            >
              {step.state === "done" ? (
                <>
                  <Check size={14} weight="bold" aria-hidden />
                  <Box component="span" sx={visuallyHidden}>
                    Done:
                  </Box>
                </>
              ) : (
                i + 1
              )}
            </Box>
            <Box sx={{ position: "relative", flexShrink: 0 }}>
              <Typography
                sx={{
                  ...CAPTION_SX,
                  height: 24,
                  display: "flex",
                  alignItems: "center",
                  color: reached ? CVH_DARK_GREY : "grey.400",
                }}
              >
                {step.label}
              </Typography>
              {/* Under the label without widening the step, so every
                  connector starts right after its label. */}
              {step.detail && (
                <Typography
                  sx={{
                    position: "absolute",
                    top: 24,
                    left: 0,
                    fontSize: 11,
                    lineHeight: "16px",
                    color: "#627077",
                    whiteSpace: "nowrap",
                  }}
                >
                  {step.detail}
                </Typography>
              )}
            </Box>
            {!last && (
              <Box
                aria-hidden
                sx={{
                  flex: 1,
                  minWidth: 16,
                  height: 24,
                  display: "flex",
                  alignItems: "center",
                }}
              >
                <Box
                  sx={{
                    flex: 1,
                    height: "1px",
                    bgcolor: step.state === "done" ? CVH_DARK_GREY : "divider",
                  }}
                />
              </Box>
            )}
          </Stack>
        );
      })}
    </Stack>
  );
}

/**
 * The bar's warning line: too many matches to pick from while finding in
 * Explore, or the add limit reached in Browse. Explore lists no more files
 * than the limit, so reaching it there leaves nothing out.
 */
export function libraryWarning({
  tab,
  selectingIds,
  exploreFileIds,
  selectedCount,
}: LibraryProgress): string | null {
  if (tab === "explore" && selectingIds === null) {
    return exploreSummary(exploreFileIds).warning;
  }
  return tab === "browse" && selectedCount >= MAX_ADD_FILES
    ? `You can add up to ${MAX_ADD_FILES} files at a time.`
    : null;
}
