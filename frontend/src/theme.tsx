import { createTheme } from "@mui/material/styles";

declare module "@mui/material/styles" {
  interface TypographyVariants {
    overlineSmall: React.CSSProperties;
  }

  // allow configuration using `createTheme()`
  interface TypographyVariantsOptions {
    overlineSmall?: React.CSSProperties;
  }
}

declare module "@mui/material/Typography" {
  interface TypographyPropsVariantOverrides {
    overlineSmall: true;
  }
}

const theme = createTheme({
  palette: {
    primary: {
      main: "#000000", // Black - primary action
      dark: "#3A4247", // primary/dark in the design: hover, borders
      contrastText: "#FFFFFF", // White text on black
    },
    secondary: {
      main: "#FFFFFF", // White buttons / secondary surfaces
      contrastText: "#212121",
    },
    info: {
      main: "#3054A6", // CVH blue - links, info alerts, the library dialog
      dark: "#213C7A",
    },
    success: {
      main: "#27AE60", // Published / processed
      contrastText: "#FFFFFF",
    },
    warning: {
      main: "#E0A030",
      light: "#FFF4E0",
    },
    grey: {
      50: "#F5F7FA", // App background (soft neutral)
      100: "#EFF3F5", // Gray01
      200: "#E2E9EC", // Gray03
      300: "#CAD5DA", // Gray04
      400: "#8A9EA8", // Gray05
      600: "#657681", // Gray06
      800: "#4E5A63", // Gray08
    },
    divider: "#CAD5DA", // Gray04
    background: {
      default: "#F5F7FA", // App background
      paper: "#FFFFFF", // Cards, modals, tables
    },
    text: {
      primary: "#212121",
      secondary: "#4E5A63",
      disabled: "#8A9EA8", // Gray05
    },
  },

  components: {
    MuiOutlinedInput: {
      styleOverrides: {
        root: { borderRadius: 6 },
      },
    },
    MuiDialog: {
      styleOverrides: {
        paper: ({ theme }) => ({
          borderRadius: 12,
          border: `1px solid ${theme.palette.divider}`,
          boxShadow: "0 12px 40px rgba(33, 33, 33, 0.18)",
        }),
        paperFullScreen: { borderRadius: 0, border: 0, boxShadow: "none" },
      },
    },
    MuiDialogActions: {
      styleOverrides: {
        root: ({ theme }) => ({
          borderTop: `1px solid ${theme.palette.divider}`,
          padding: "16px 24px",
        }),
      },
    },
    MuiTableHead: {
      styleOverrides: {
        root: ({ theme }) => ({
          backgroundColor: theme.palette.grey[100],
          "& th": { fontWeight: 600 },
        }),
      },
    },
    MuiTableRow: {
      styleOverrides: {
        root: { "&.Mui-selected": { backgroundColor: "#F5F8FD" } },
      },
    },
    MuiChip: {
      // Only uncoloured chips; a coloured one keeps its colour.
      variants: [
        {
          props: { variant: "filled", color: "default" },
          style: ({ theme }) => ({ backgroundColor: theme.palette.grey[100] }),
        },
      ],
    },
    MuiAlert: {
      styleOverrides: {
        standardWarning: ({ theme }) => ({
          backgroundColor: theme.palette.warning.light,
          border: `1px solid ${theme.palette.warning.main}`,
          color: "#663C00",
        }),
        // MUI picks dark text for success.main, so the filled toast gets a
        // darker green that white text reads on (5.4:1).
        filledSuccess: { backgroundColor: "#1B7A40", color: "#FFFFFF" },
        standardInfo: {
          backgroundColor: "#E9EFFB",
          border: "1px solid #B8C5E3",
        },
      },
    },
  },

  typography: {
    fontFamily: '"Helvetica Neue", "Arial", sans-serif',

    // Headlines
    h1: {
      // Headline/Large
      fontSize: "32px",
      fontWeight: 400,
      lineHeight: "40px",
    },
    h2: {
      // Headline/Medium
      fontSize: "28px",
      fontWeight: 400,
      lineHeight: "36px",
    },
    h3: {
      // Headline/Small
      fontSize: "24px",
      fontWeight: 400,
      lineHeight: "32px",
    },

    // Titles
    h4: {
      // Title/Large
      fontSize: "22px",
      fontWeight: 500,
      lineHeight: "28px",
    },
    h5: {
      // Title/Medium
      fontSize: "16px",
      fontWeight: 500,
      lineHeight: "24px",
      letterSpacing: "0.15px",
    },
    h6: {
      // Title/Small
      fontFamily: 'Roboto, "Helvetica Neue", Arial, sans-serif',
      fontSize: "14px",
      fontWeight: 500,
      lineHeight: "20px",
      letterSpacing: "0.1px",
    },

    // Button Text Bold
    button: {
      fontSize: "14px",
      fontWeight: 500,
      lineHeight: "130%", // ~18.2px
      letterSpacing: "0.28px",
      textTransform: "none",
    },

    // Body
    body1: {
      // Body/Large
      fontSize: "16px",
      fontWeight: 400,
      lineHeight: "24px",
      letterSpacing: "0.5px",
    },
    body2: {
      // Body/Medium
      fontSize: "14px",
      fontWeight: 400,
      lineHeight: "20px",
      letterSpacing: "0.25px",
    },

    // Labels
    subtitle1: {
      // Label/Large
      fontSize: "14px",
      fontWeight: 500,
      lineHeight: "20px",
      letterSpacing: "0.1px",
    },
    subtitle2: {
      // Label/Medium
      fontSize: "12px",
      fontWeight: 500,
      lineHeight: "16px",
      letterSpacing: "0.5px",
    },
    caption: {
      // Label/Small
      fontSize: "11px",
      fontWeight: 500,
      lineHeight: "16px",
      letterSpacing: "0.5px",
    },

    // Overlines
    overline: {
      // Label/Overline Large
      fontSize: "14px",
      fontWeight: 500,
      lineHeight: "20px",
      letterSpacing: "1px",
      textTransform: "uppercase",
    },
    overlineSmall: {
      // Custom
      fontSize: "12px",
      fontWeight: 400,
      lineHeight: "20px",
      letterSpacing: "1px",
      textTransform: "uppercase",
    },
  },
});

// The Browse Library dialog, its tag strip and tag editors use the CVH blue
// for actions and selection; the rest of the app keeps black.
export const libraryTheme = createTheme(theme, {
  palette: {
    primary: theme.palette.info,
  },
});

export default theme;
