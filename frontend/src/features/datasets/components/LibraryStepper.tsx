import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { visuallyHidden } from "@mui/utils";
import { Check } from "@phosphor-icons/react";

export type StepState = "done" | "active" | "todo";
export type LibraryStep = { label: string; state: StepState; detail?: string };

const DARK = "#3A4247";
const TODO = "#8A9EA8";
const LINE = "#CAD5DA";

const CAPTION_SX = {
  fontSize: 11,
  fontWeight: 500,
  lineHeight: "16px",
  letterSpacing: "0.55px",
  whiteSpace: "nowrap",
} as const;

/**
 * Where an add from the Data Library is up to: choose a library, find
 * files, select them, add them. A step's state is what the user has done,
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
            sx={{ flex: last ? "0 0 auto" : 1, minWidth: 0 }}
          >
            <Box
              sx={{
                width: 24,
                height: 24,
                flexShrink: 0,
                borderRadius: "12px",
                bgcolor: reached ? DARK : TODO,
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
            <Stack sx={{ minWidth: 0 }}>
              <Typography
                sx={{
                  ...CAPTION_SX,
                  height: 24,
                  display: "flex",
                  alignItems: "center",
                  color: reached ? DARK : TODO,
                }}
              >
                {step.label}
              </Typography>
              {step.detail && (
                <Typography
                  sx={{ fontSize: 11, color: "#627077", whiteSpace: "nowrap" }}
                >
                  {step.detail}
                </Typography>
              )}
            </Stack>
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
                    bgcolor: step.state === "done" ? DARK : LINE,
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
