import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CustomTagEditor, LibraryTagEditor } from "./TagEditors";

describe("CustomTagEditor", () => {
  const renderEditor = (overrides = {}) => {
    const props = {
      initial: { key: "", tag: "" },
      isNew: true,
      appliedKeys: new Set(["assay", "set"]),
      workspaceTags: [
        { key: "Condition", tag: "untreated" },
        { key: "condition", tag: "4h chase" },
        { key: "condition", tag: "untreated" },
      ],
      libraryKeyFor: (key: string) =>
        key.trim().toLowerCase() === "assay"
          ? { key: "assay" as const, title: "assay" }
          : undefined,
      onEditLibraryKey: vi.fn(),
      onDone: vi.fn(),
      onCancel: vi.fn(),
      ...overrides,
    };
    render(<CustomTagEditor {...props} />);
    return props;
  };

  it("warns when the selection already gets that tag", async () => {
    const props = renderEditor();
    await userEvent.type(screen.getByLabelText("Title"), " Assay");
    await userEvent.type(screen.getByLabelText("Value"), "x");

    expect(screen.getByText(/already have a tag titled/)).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Add Anyway" }));
    expect(props.onDone).toHaveBeenCalledWith({ key: "Assay", tag: "x" });
  });

  it("links to the library tag it clashes with", async () => {
    const props = renderEditor();
    // Named after the existing tag, not the casing typed.
    await userEvent.type(screen.getByLabelText("Title"), "ASSAY");

    await userEvent.click(
      screen.getByRole("button", { name: "Edit Assay Tag" }),
    );
    expect(props.onEditLibraryKey).toHaveBeenCalledWith("assay");
  });

  it("shows only the duplicate warning when the title is taken", async () => {
    renderEditor({ workspaceTags: [{ key: "assay", tag: "Hi-C" }] });
    await userEvent.type(screen.getByLabelText("Title"), "assay");

    expect(screen.getByText("Duplicate Tag Title")).toBeVisible();
    expect(screen.queryByText(/This workspace already has/)).toBeNull();
  });

  it("offers the values the workspace already uses with that title", async () => {
    const props = renderEditor();
    await userEvent.type(screen.getByLabelText("Title"), "CONDITION ");

    expect(screen.getByText(/This workspace already has/)).toBeVisible();
    // Each value once.
    expect(screen.getAllByRole("button", { name: "untreated" })).toHaveLength(
      1,
    );
    await userEvent.click(screen.getByRole("button", { name: "4h chase" }));
    expect(screen.getByLabelText("Value")).toHaveValue("4h chase");

    await userEvent.click(screen.getByRole("button", { name: "Add Tag" }));
    expect(props.onDone).toHaveBeenCalledWith({
      key: "CONDITION",
      tag: "4h chase",
    });
  });

  it("needs a title and a value", async () => {
    renderEditor();
    const add = screen.getByRole("button", { name: "Add Tag" });
    expect(add).toBeDisabled();
    await userEvent.type(screen.getByLabelText("Value"), "x");
    expect(add).toBeDisabled();
    await userEvent.type(screen.getByLabelText("Title"), "batch");
    expect(add).toBeEnabled();
  });

  it("doesn't warn about a tag it isn't", async () => {
    renderEditor({ initial: { key: "batch", tag: "1" } });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("LibraryTagEditor", () => {
  const renderEditor = (overrides = {}) => {
    const props = {
      libraryKey: "biosample" as const,
      sourceName: "ENCODE",
      appliedKeys: new Set(["assay"]),
      initial: {
        key: "biosample",
        on: true,
        rows: [
          { source: "IMR-90", tag: "IMR-90", on: true, count: 2 },
          {
            source: "whole organism",
            tag: "whole organism",
            on: true,
            count: 2,
          },
        ],
      },
      hiddenEdits: false,
      onDone: vi.fn(),
      onCancel: vi.fn(),
      ...overrides,
    };
    render(<LibraryTagEditor {...props} />);
    return props;
  };

  it("can reset only once a name differs from the library", async () => {
    renderEditor();
    const reset = screen.getByRole("button", {
      name: "Reset to ENCODE Values",
    });
    expect(reset).toBeDisabled();

    // Leaving a value out isn't a rename.
    await userEvent.click(
      screen.getByRole("checkbox", { name: "Apply IMR-90" }),
    );
    expect(reset).toBeDisabled();

    await userEvent.type(
      screen.getByRole("textbox", { name: "Tag for whole organism" }),
      "s",
    );
    expect(reset).toBeEnabled();
  });

  it("can reset renames of values outside the selection", () => {
    renderEditor({ hiddenEdits: true });
    expect(
      screen.getByRole("button", { name: "Reset to ENCODE Values" }),
    ).toBeEnabled();
  });

  it("doesn't warn of a duplicate title when every value is left out", async () => {
    renderEditor();
    for (const value of ["IMR-90", "whole organism"]) {
      await userEvent.click(
        screen.getByRole("checkbox", { name: `Apply ${value}` }),
      );
    }
    const title = screen.getByLabelText("Title");
    await userEvent.clear(title);
    await userEvent.type(title, "Assay");

    expect(screen.queryByText(/already have a tag titled/)).toBeNull();
    expect(screen.getByRole("button", { name: "Done" })).toBeEnabled();
  });

  it("warns when renamed to a title the selection already gets", async () => {
    renderEditor();
    const title = screen.getByLabelText("Title");
    await userEvent.clear(title);
    await userEvent.type(title, "Assay");

    expect(screen.getByText(/already have a tag titled/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Save Anyway" })).toBeEnabled();
  });

  it("renames the key and its values, and skips unticked ones", async () => {
    const props = renderEditor();
    const title = screen.getByLabelText("Title");
    await userEvent.clear(title);
    await userEvent.type(title, "cell line");
    expect(screen.getByText("was biosample")).toBeVisible();

    const imr90 = screen.getByRole("textbox", { name: "Tag for IMR-90" });
    await userEvent.clear(imr90);
    await userEvent.type(imr90, "IMR90");
    await userEvent.click(
      screen.getByRole("checkbox", { name: "Apply whole organism" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Done" }));

    expect(props.onDone).toHaveBeenCalledWith({
      key: "cell line",
      rows: [
        { source: "IMR-90", tag: "IMR90", on: true, count: 2 },
        {
          source: "whole organism",
          tag: "whole organism",
          on: false,
          count: 2,
        },
      ],
      reset: false,
    });
  });

  it("needs a name for every applied value", async () => {
    renderEditor();
    await userEvent.clear(
      screen.getByRole("textbox", { name: "Tag for IMR-90" }),
    );
    expect(screen.getByRole("button", { name: "Done" })).toBeDisabled();

    // Not once that value is left out.
    await userEvent.click(
      screen.getByRole("checkbox", { name: "Apply IMR-90" }),
    );
    expect(screen.getByRole("button", { name: "Done" })).toBeEnabled();
  });

  it("resets names to the library's in place, keeping ticks, kept by Done", async () => {
    const props = renderEditor();
    const title = screen.getByLabelText("Title");
    await userEvent.clear(title);
    await userEvent.type(title, "cell line");
    const imr90 = screen.getByRole("textbox", { name: "Tag for IMR-90" });
    await userEvent.clear(imr90);
    await userEvent.type(imr90, "IMR90");
    await userEvent.click(
      screen.getByRole("checkbox", { name: "Apply whole organism" }),
    );

    await userEvent.click(
      screen.getByRole("button", { name: "Reset to ENCODE Values" }),
    );
    expect(title).toHaveValue("biosample");
    expect(imr90).toHaveValue("IMR-90");
    expect(
      screen.getByRole("checkbox", { name: "Apply whole organism" }),
    ).not.toBeChecked();
    expect(props.onDone).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(props.onDone).toHaveBeenCalledWith({
      key: "biosample",
      rows: [
        { source: "IMR-90", tag: "IMR-90", on: true, count: 2 },
        {
          source: "whole organism",
          tag: "whole organism",
          on: false,
          count: 2,
        },
      ],
      reset: true,
    });
  });
});
