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
      contrastText: "#FFFFFF", // White text on black
    },
    secondary: {
      main: "#FFFFFF", // White buttons / secondary surfaces
      contrastText: "#000000",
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
      primary: "#000000",
      secondary: "#4E5A63",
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

// CVH blue: the library's actions and selection, and links on the landing
// and changelog pages.
export const CVH_BLUE = "#3054A6";

/**
 * The Browse Library dialog's look, from the library mockups: CVH blue for
 * actions and selection, and the mockups' surfaces. Only that dialog uses
 * it (through DialogButton's `dialogTheme`), so the rest of the app is as is.
 */
export const libraryTheme = createTheme(theme, {
  palette: {
    primary: { main: CVH_BLUE, dark: "#213C7A" },
    text: { primary: "#212121" },
  },
  components: {
    MuiOutlinedInput: {
      styleOverrides: {
        root: { borderRadius: 6 },
      },
    },
    MuiDialog: {
      styleOverrides: {
        paper: {
          borderRadius: 12,
          border: `1px solid ${theme.palette.divider}`,
          boxShadow: "0 12px 40px rgba(33, 33, 33, 0.18)",
        },
        paperFullScreen: { borderRadius: 0, border: 0, boxShadow: "none" },
      },
    },
    MuiDialogActions: {
      styleOverrides: {
        root: {
          borderTop: `1px solid ${theme.palette.divider}`,
          padding: "16px 24px",
        },
      },
    },
    MuiTableHead: {
      styleOverrides: {
        root: {
          backgroundColor: theme.palette.grey[100],
          "& th": { fontWeight: 600 },
        },
      },
    },
    MuiTableRow: {
      styleOverrides: {
        root: { "&.Mui-selected": { backgroundColor: "#F5F8FD" } },
      },
    },
    MuiAlert: {
      styleOverrides: {
        standardWarning: {
          backgroundColor: "#FFF4E0",
          border: "1px solid #E0A030",
          color: "#663C00",
          "& .MuiAlert-icon": { color: "#E0A030" },
        },
        standardInfo: {
          backgroundColor: "#E9EFFB",
          border: "1px solid #B8C5E3",
        },
      },
    },
  },
});

export default theme;
