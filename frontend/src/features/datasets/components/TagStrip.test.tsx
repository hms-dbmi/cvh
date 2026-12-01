import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import type { CfdbFile } from "@/api/cfdb";
import { EMPTY_TAG_EDITS, fileTags, type TagEdits } from "../libraryTags";
import TagStrip from "./TagStrip";

const file = (localId: string, biosample: string): CfdbFile => ({
  localId,
  filename: `${localId}.bigWig`,
  dcc: { id: "d", dccName: "ENCODE", dccAbbreviation: "ENCODE" },
  assayType: { id: "a", name: "ChIP-seq" },
  collections: [
    {
      localId: "c",
      name: "Collection",
      lab: "Some Lab",
      biosamples: [{ anatomy: { name: biosample } }],
    },
  ],
});
const files = [file("a", "IMR-90"), file("b", "K562")];

// The strip with its edits kept, as the library dialog keeps them.
let latest: TagEdits = EMPTY_TAG_EDITS;
function Strip() {
  const [edits, setEdits] = useState(EMPTY_TAG_EDITS);
  latest = edits;
  return (
    <TagStrip
      files={files}
      tagging={{ edits, onChange: setEdits, workspaceTags: [] }}
    />
  );
}

const sent = () => files.map((f) => fileTags(f, latest));
const openKey = (name: string) => userEvent.click(keyButton(name));
// A tag in the strip, named by what it shows ("biosample · 2 values").
const keyButton = (name: string) =>
  screen.getByRole("button", { name: new RegExp(`^${name} ·`) });
const editor = () => screen.getByRole("dialog");

describe("TagStrip", () => {
  beforeEach(() => {
    latest = EMPTY_TAG_EDITS;
  });

  it("keeps a tag whose values are all left out, so it can be reset", async () => {
    render(<Strip />);
    await openKey("biosample");
    for (const value of ["IMR-90", "K562"]) {
      await userEvent.click(
        within(editor()).getByRole("checkbox", { name: `Apply ${value}` }),
      );
    }
    await userEvent.click(
      within(editor()).getByRole("button", { name: "Done" }),
    );

    expect(sent()[0].some((t) => t.key === "biosample")).toBe(false);
    expect(keyButton("biosample")).toHaveTextContent("0 values");

    await openKey("biosample");
    await userEvent.click(
      within(editor()).getByRole("button", { name: "Reset to Library Values" }),
    );
    expect(sent()[1]).toContainEqual({ key: "biosample", tag: "K562" });
  });

  it("resets a tag's values without turning it off", async () => {
    render(<Strip />);
    // Lab is off by default.
    await userEvent.click(screen.getByRole("checkbox", { name: "Apply lab" }));
    await openKey("lab");
    const lab = within(editor()).getByRole("textbox", {
      name: "Tag for Some Lab",
    });
    await userEvent.clear(lab);
    await userEvent.type(lab, "Mine");
    await userEvent.click(
      within(editor()).getByRole("button", { name: "Done" }),
    );
    expect(sent()[0]).toContainEqual({ key: "lab", tag: "Mine" });

    await openKey("lab");
    await userEvent.click(
      within(editor()).getByRole("button", { name: "Reset to Library Values" }),
    );
    expect(sent()[0]).toContainEqual({ key: "lab", tag: "Some Lab" });
  });

  it("merges values renamed alike into one tag", async () => {
    render(<Strip />);
    await openKey("biosample");
    const k562 = within(editor()).getByRole("textbox", {
      name: "Tag for K562",
    });
    await userEvent.clear(k562);
    await userEvent.type(k562, "IMR-90");
    await userEvent.click(
      within(editor()).getByRole("button", { name: "Done" }),
    );

    expect(keyButton("biosample")).toHaveTextContent("1 value");
    expect(sent()[1]).toContainEqual({ key: "biosample", tag: "IMR-90" });
  });

  it("adds a custom tag, and removes it", async () => {
    render(<Strip />);
    await userEvent.click(screen.getByRole("button", { name: "Add Tag" }));
    await userEvent.type(within(editor()).getByLabelText("Title"), "set");
    await userEvent.type(within(editor()).getByLabelText("Value"), "batch 1");
    await userEvent.click(
      within(editor()).getByRole("button", { name: "Add Tag" }),
    );
    expect(sent()[0]).toContainEqual({ key: "set", tag: "batch 1" });

    await openKey("set");
    await userEvent.click(
      within(editor()).getByRole("button", { name: "Remove Tag" }),
    );
    expect(sent()[0].some((t) => t.key === "set")).toBe(false);
  });

  it("opens the library tag a new title clashes with", async () => {
    render(<Strip />);
    await userEvent.click(screen.getByRole("button", { name: "Add Tag" }));
    await userEvent.type(within(editor()).getByLabelText("Title"), "assay");
    await userEvent.click(
      within(editor()).getByRole("button", { name: "Edit the assay tag" }),
    );

    expect(within(editor()).getByText("Edit Tag")).toBeVisible();
    expect(within(editor()).getByLabelText("Title")).toHaveValue("assay");
  });

  it("warns when turning a tag on gives files two with one title", async () => {
    render(<Strip />);
    await userEvent.click(screen.getByRole("button", { name: "Add Tag" }));
    await userEvent.type(within(editor()).getByLabelText("Title"), "lab");
    await userEvent.type(within(editor()).getByLabelText("Value"), "mine");
    // Lab is off by default, so no clash yet.
    await userEvent.click(
      within(editor()).getByRole("button", { name: "Add Tag" }),
    );
    expect(screen.queryByText(/would get two tags/)).not.toBeInTheDocument();

    await userEvent.click(
      screen.getAllByRole("checkbox", { name: "Apply lab" })[0],
    );
    expect(screen.getByText(/would get two tags/)).toBeVisible();
  });
});
