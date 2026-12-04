import Alert from "@mui/material/Alert";
import AlertTitle from "@mui/material/AlertTitle";
import Stack from "@mui/material/Stack";
import { Info, Warning } from "@phosphor-icons/react";
import type { ReactNode } from "react";

export const BANNER_COLORS = {
  info: "#3B73E0",
  warning: "#E18240",
  // The Data Library designs' warning, darker than the profile's.
  libraryWarning: "#96621B",
};

/**
 * The designs' inline banner: a white box outlined in the status colour,
 * with its icon, an optional title, text and actions.
 */
export default function Banner({
  severity,
  title,
  children,
  action,
}: {
  severity: keyof typeof BANNER_COLORS;
  title?: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
}) {
  const color = BANNER_COLORS[severity];
  const info = severity === "info";
  return (
    <Alert
      variant="outlined"
      severity={info ? "info" : "warning"}
      icon={info ? <Info size={20} /> : <Warning size={20} />}
      // The design's spacing, in place of MUI's: 12px by 16px around, 10px
      // after the icon, 4px under the title and 8px above the actions.
      sx={{
        width: "100%",
        boxSizing: "border-box",
        px: 2,
        py: 1.5,
        borderRadius: "8px",
        borderColor: color,
        backgroundColor: "background.paper",
        color: "#212121",
        fontSize: 14,
        lineHeight: "20px",
        letterSpacing: "0.25px",
        "& .MuiAlert-icon": { color, p: 0, mr: "10px", opacity: 1 },
        "& .MuiAlert-message": {
          p: 0,
          display: "flex",
          flexDirection: "column",
          gap: 0.5,
          minWidth: 0,
        },
      }}
    >
      {title && (
        <AlertTitle
          sx={{
            m: 0,
            fontSize: 14,
            fontWeight: 500,
            lineHeight: "20px",
            color: "#212121",
            display: "flex",
            alignItems: "center",
            gap: 1,
          }}
        >
          {title}
        </AlertTitle>
      )}
      {children && <div>{children}</div>}
      {action && <Stack pt={0.5}>{action}</Stack>}
    </Alert>
  );
}
