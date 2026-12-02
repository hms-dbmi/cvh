import Alert from "@mui/material/Alert";
import type { ButtonProps } from "@mui/material/Button";
import { type Theme, ThemeProvider } from "@mui/material/styles";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import theme, { libraryTheme } from "@/theme";
import DialogButton from "./DialogButton";

// MUI paints contained buttons through a CSS variable jsdom doesn't resolve.
const background = (el: HTMLElement) => {
  const style = getComputedStyle(el);
  const name = style.backgroundColor.match(/^var\((--[\w-]+)\)$/)?.[1];
  const value = name
    ? style.getPropertyValue(name).trim()
    : style.backgroundColor;
  return value.startsWith("#") ? hexToRgb(value) : value;
};
const hexToRgb = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) =>
    Number.parseInt(hex.slice(i, i + 2), 16),
  );
  return `rgb(${r}, ${g}, ${b})`;
};
const BLACK = "rgb(0, 0, 0)";
const BLUE = "rgb(48, 84, 166)";

function renderDialog(props: {
  dialogTheme?: Theme;
  closeButtonProps?: Partial<ButtonProps>;
}) {
  render(
    <ThemeProvider theme={theme}>
      <DialogButton
        open
        setOpen={vi.fn()}
        text={{ button: "Open", title: "Title" }}
        isForm={false}
        buttonProps={{ variant: "contained" }}
        {...props}
      >
        Body
      </DialogButton>
    </ThemeProvider>,
  );
}

describe("DialogButton", () => {
  it("themes the dialog but not the button that opens it", () => {
    renderDialog({ dialogTheme: libraryTheme });
    // The open dialog hides the page, trigger included, from the a11y tree.
    const trigger = screen.getByRole("button", { name: "Open", hidden: true });
    expect(background(trigger)).toBe(BLACK);
    expect(background(screen.getByRole("button", { name: "Done" }))).toBe(BLUE);
  });

  it("adds a caller's Done style to the shared one", () => {
    renderDialog({ closeButtonProps: { sx: { bgcolor: "info.main" } } });
    const done = screen.getByRole("button", { name: "Done" });
    expect(background(done)).toBe(BLUE);
    expect(getComputedStyle(done).padding).toBe("12px 16px");
  });
});

describe("theme", () => {
  it("puts white text on a success toast", () => {
    render(
      <ThemeProvider theme={theme}>
        <Alert variant="filled" severity="success">
          Saved
        </Alert>
      </ThemeProvider>,
    );
    expect(getComputedStyle(screen.getByRole("alert")).color).toBe(
      "rgb(255, 255, 255)",
    );
  });
});
