import type { ButtonProps } from "@mui/material/Button";
import { type Theme, ThemeProvider } from "@mui/material/styles";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import theme, { libraryTheme } from "@/theme";
import DialogButton from "./DialogButton";

// MUI paints buttons through CSS variables jsdom doesn't resolve.
const cssColor = (el: HTMLElement, property: "color" | "backgroundColor") => {
  const style = getComputedStyle(el);
  const name = style[property].match(/^var\((--[\w-]+)\)$/)?.[1];
  const value = name ? style.getPropertyValue(name).trim() : style[property];
  return value.startsWith("#") ? hexToRgb(value) : value;
};
const background = (el: HTMLElement) => cssColor(el, "backgroundColor");
const hexToRgb = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) =>
    Number.parseInt(hex.slice(i, i + 2), 16),
  );
  return `rgb(${r}, ${g}, ${b})`;
};
const BLACK = "rgb(0, 0, 0)";
const BLUE = "rgb(48, 84, 166)";
const DARK_GREY = "rgb(58, 66, 71)";

function renderDialog(props: {
  dialogTheme?: Theme;
  closeButtonProps?: Partial<ButtonProps>;
  buttonProps?: Partial<ButtonProps>;
}) {
  const setOpen = vi.fn();
  render(
    <ThemeProvider theme={theme}>
      <DialogButton
        open
        setOpen={setOpen}
        text={{ button: "Open", title: "Title" }}
        isForm={false}
        buttonProps={{ variant: "contained" }}
        {...props}
      >
        Body
      </DialogButton>
    </ThemeProvider>,
  );
  return setOpen;
}

describe("DialogButton", () => {
  it("themes the dialog but not the button that opens it", () => {
    renderDialog({ dialogTheme: libraryTheme, buttonProps: {} });
    // The open dialog hides the page, trigger included, from the a11y tree.
    const trigger = screen.getByRole("button", { name: "Open", hidden: true });
    // An outlined button in the page's primary, black, not the library's blue.
    expect(cssColor(trigger, "color")).toBe(BLACK);
    // The library rules off its actions; other dialogs don't.
    const actions = screen.getByRole("button", { name: "Done" }).parentElement;
    expect(actions && getComputedStyle(actions).borderTopStyle).toBe("solid");
  });

  it("gives every dialog the same title and buttons", () => {
    renderDialog({});
    const title = screen.getByRole("heading", { name: "Title" });
    expect(getComputedStyle(title).fontSize).toBe("32px");
    expect(getComputedStyle(title).textTransform).toBe("none");
    const done = screen.getByRole("button", { name: "Done" });
    expect(background(done)).toBe(DARK_GREY);
    expect(getComputedStyle(done).padding).toBe("8px 12px");
  });

  it("adds a caller's Done style to the dialog's", () => {
    renderDialog({ closeButtonProps: { sx: { bgcolor: "#3054A6" } } });
    const done = screen.getByRole("button", { name: "Done" });
    expect(background(done)).toBe(BLUE);
    expect(getComputedStyle(done).padding).toBe("8px 12px");
  });

  it("closes from the header, which isn't part of the dialog's name", () => {
    const setOpen = renderDialog({});
    expect(screen.getByRole("dialog", { name: "Title" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(setOpen).toHaveBeenCalledWith(false);
  });
});
