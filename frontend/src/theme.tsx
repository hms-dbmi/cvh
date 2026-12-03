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

// The dark grey of CVH's filled buttons, bottom bar and footer.
export const CVH_DARK_GREY = "#3A4247";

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

  components: {
    // Filled buttons are dark grey, not the primary palette's colour, here
    // and in the library theme built from this one.
    MuiButton: {
      variants: [
        {
          props: { variant: "contained", color: "primary" },
          style: {
            "--variant-containedBg": CVH_DARK_GREY,
            // As MUI's own hover: touch screens would keep it after a tap.
            "@media (hover: hover)": {
              "&:hover": { "--variant-containedBg": "#262C30" },
            },
          },
        },
      ],
    },
    // Every dialog, after the profile's Update Name design: a large
    // sentence-case title and dark text buttons.
    MuiDialogTitle: {
      styleOverrides: {
        root: {
          fontSize: 32,
          fontWeight: 400,
          lineHeight: "40px",
          letterSpacing: 0,
          // gosling-designer-vec's stylesheet uppercases every h2.
          textTransform: "none",
          color: "#212121",
        },
      },
    },
    MuiDialogActions: {
      styleOverrides: {
        root: {
          // Direct children only: bars laid out inside the actions, like the
          // library's, size their own buttons. This outranks a button's own
          // sx, so padding or a radius set there on a direct child is ignored.
          "& > .MuiButton-root": { padding: "8px 12px", borderRadius: 8 },
          // Less the 1px border, so it lines up with a filled button.
          "& > .MuiButton-outlined": { padding: "7px 11px" },
          // Through the variable, so MUI's disabled grey still wins.
          "& > .MuiButton-text.MuiButton-colorPrimary": {
            "--variant-textColor": "#212121",
          },
        },
      },
    },
  },
});

// CVH blue: the library's selection and other primary-coloured controls,
// and links on the landing and changelog pages.
export const CVH_BLUE = "#3054A6";

/**
 * The Browse Library dialog's look, from the library mockups: CVH blue for
 * selection and other primary-coloured controls (filled buttons stay dark
 * grey, as in the rest of the app), and the mockups' surfaces. Only that dialog uses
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
    // Sticky header cells paint their own background over the head's.
    MuiTableCell: {
      styleOverrides: {
        stickyHeader: { backgroundColor: theme.palette.grey[100] },
      },
    },
    MuiTableRow: {
      styleOverrides: {
        root: { "&.Mui-selected": { backgroundColor: "#F5F8FD" } },
      },
    },
  },
});

export default theme;
