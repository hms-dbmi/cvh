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
      sx={{
        width: "100%",
        borderRadius: "8px",
        borderColor: color,
        backgroundColor: "background.paper",
        color: "#212121",
        "& .MuiAlert-icon": { color },
      }}
    >
      {title && (
        <AlertTitle
          sx={{
            fontSize: 14,
            fontWeight: 500,
            color: "#212121",
            display: "flex",
            alignItems: "center",
            gap: 1,
          }}
        >
          {title}
        </AlertTitle>
      )}
      {children}
      {action && <Stack pt={1}>{action}</Stack>}
    </Alert>
  );
}
