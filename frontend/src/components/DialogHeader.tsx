import DialogTitle from "@mui/material/DialogTitle";
import IconButton from "@mui/material/IconButton";
import Stack from "@mui/material/Stack";
import { X } from "@phosphor-icons/react";
import type { ReactNode } from "react";

/**
 * A dialog's title with a close button beside it, as in the designs. The
 * button sits outside the title so the dialog's name is just the title.
 */
export default function DialogHeader({
  children,
  onClose,
  size = "large",
}: {
  children: ReactNode;
  onClose: () => void;
  // Small for a one-line confirmation, where 32px would shout.
  size?: "large" | "small";
}) {
  return (
    <Stack
      direction="row"
      alignItems="center"
      sx={{
        pr: 2,
        // The wrapper hides the title from MUI's own "title + content" rule.
        "& + .MuiDialogContent-root": { pt: 0 },
      }}
    >
      <DialogTitle
        sx={[
          { flex: 1, minWidth: 0 },
          size === "small" && { fontSize: 24, lineHeight: "32px" },
        ]}
      >
        {children}
      </DialogTitle>
      <IconButton
        aria-label="Close"
        onClick={onClose}
        sx={{ color: "#212121", p: 0.5 }}
      >
        <X size={size === "small" ? 24 : 32} />
      </IconButton>
    </Stack>
  );
}
