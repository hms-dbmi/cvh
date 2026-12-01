import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CfdbFile } from "@/api/cfdb";
import { useSnackbarStore } from "@/components/Snackbar/useSnackbarStore";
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

// The strip with its edits and files kept, as the library dialog keeps them.
let latest: TagEdits = EMPTY_TAG_EDITS;
let latestFiles: CfdbFile[] = files;
function Strip({ initial = files }: { initial?: CfdbFile[] }) {
  const [edits, setEdits] = useState(EMPTY_TAG_EDITS);
  const [selected, setSelected] = useState(initial);
  latest = edits;
  latestFiles = selected;
  return (
    <>
      {/* Stands in for ticking the other files in the table. */}
      <button
        type="button"
        onClick={() =>
          setSelected((prev) => [
            ...prev,
            ...files.filter((f) => !prev.some((p) => p.localId === f.localId)),
          ])
        }
      >
        Select the rest
      </button>
      <TagStrip
        files={selected}
        tagging={{
          edits,
          onChange: setEdits,
          workspaceTags: [],
          onFilesChange: (fetched) =>
            setSelected((prev) =>
              prev.map(
                (f) => fetched.find((g) => g.localId === f.localId) ?? f,
              ),
            ),
        }}
      />
    </>
  );
}

const sent = () => latestFiles.map((f) => fileTags(f, latest));
const addOwnTag = async () => {
  await userEvent.click(screen.getByRole("button", { name: "Add Tag" }));
  await userEvent.click(
    screen.getByRole("menuitem", { name: "Your own tag…" }),
  );
};
const openKey = (name: string) => userEvent.click(keyButton(name));
// A tag in the strip, named by what it shows ("biosample · 2 values").
const keyButton = (name: string) =>
  screen.getByRole("button", { name: new RegExp(`^${name} ·`) });
const editor = () => screen.getByRole("dialog");

describe("TagStrip", () => {
  beforeEach(() => {
    latest = EMPTY_TAG_EDITS;
    latestFiles = files;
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
    await addOwnTag();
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
    await addOwnTag();
    await userEvent.type(within(editor()).getByLabelText("Title"), "assay");
    await userEvent.click(
      within(editor()).getByRole("button", { name: "Edit the assay tag" }),
    );

    expect(within(editor()).getByText("Edit Tag")).toBeVisible();
    expect(within(editor()).getByLabelText("Title")).toHaveValue("assay");
  });

  it("warns when turning a tag on gives files two with one title", async () => {
    render(<Strip />);
    await addOwnTag();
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

  describe("fields from the library", () => {
    const fetchMock = vi.fn();
    beforeEach(() => {
      fetchMock.mockReset();
      vi.stubGlobal("fetch", fetchMock);
    });
    afterEach(() => vi.unstubAllGlobals());

    // cfdb's answer: the files again, with the asked-for fields.
    const answer = (species?: string) =>
      Promise.resolve(
        Response.json({
          data: {
            files: {
              items: files.map((f) => ({
                ...f,
                collections: f.collections?.map((c) => ({
                  ...c,
                  subjects: species ? [{ taxonomy: { name: species } }] : [],
                })),
              })),
            },
          },
        }),
      );
    const pick = async (name: string) => {
      await userEvent.click(screen.getByRole("button", { name: "Add Tag" }));
      await userEvent.click(screen.getByRole("menuitem", { name }));
    };

    it("doesn't offer a field until it's picked, even with its values", async () => {
      const withSpecies = files.map((f) => ({
        ...f,
        collections: f.collections?.map((c) => ({
          ...c,
          subjects: [{ taxonomy: { name: "Homo sapiens" } }],
        })),
      }));
      render(<Strip initial={withSpecies} />);

      expect(
        screen.queryByRole("button", { name: /^species ·/ }),
      ).not.toBeInTheDocument();
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("fetches a picked field for the selected files and applies it", async () => {
      fetchMock.mockImplementation(() => answer("Homo sapiens"));
      render(<Strip />);
      await pick("species");

      expect(
        await screen.findByRole("button", { name: /^species · 1 value/ }),
      ).toBeVisible();
      const body = JSON.parse(fetchMock.mock.calls[0][1].body);
      expect(body.variables.input).toEqual([{ localId: ["a", "b"] }]);
      expect(sent()[0]).toContainEqual({ key: "species", tag: "Homo sapiens" });

      // Picked fields leave the menu.
      await userEvent.click(screen.getByRole("button", { name: "Add Tag" }));
      // So do fields this library (ENCODE) doesn't fill in.
      expect(
        screen.queryByRole("menuitem", { name: "assay info" }),
      ).not.toBeInTheDocument();
      expect(screen.getByRole("menuitem", { name: "analyte class" })).toBeVisible();
      expect(
        screen.queryByRole("menuitem", { name: "species" }),
      ).not.toBeInTheDocument();
    });

    it("fetches it for files selected later, and only those", async () => {
      fetchMock.mockImplementation(() => answer("Homo sapiens"));
      render(<Strip initial={[files[0]]} />);
      await pick("species");
      await screen.findByRole("button", { name: /^species · 1 value/ });

      await userEvent.click(
        screen.getByRole("button", { name: "Select the rest" }),
      );
      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
      const body = JSON.parse(fetchMock.mock.calls[1][1].body);
      expect(body.variables.input).toEqual([{ localId: ["b"] }]);
      await vi.waitFor(() =>
        expect(sent()[1]).toContainEqual({
          key: "species",
          tag: "Homo sapiens",
        }),
      );
    });

    it("keeps a picked field the files have no value for", async () => {
      fetchMock.mockImplementation(() => answer());
      render(<Strip />);
      await pick("species");

      expect(
        await screen.findByRole("button", { name: /^species · 0 values/ }),
      ).toBeVisible();
      await openKey("species");
      expect(
        within(editor()).getByText(/None of the selected files have this/),
      ).toBeVisible();
    });

    it("says so and drops the pick when cfdb can't be reached", async () => {
      fetchMock.mockImplementation(() =>
        Promise.reject(new TypeError("Failed to fetch")),
      );
      render(<Strip />);
      await pick("species");

      await vi.waitFor(() =>
        expect(useSnackbarStore.getState().message?.message).toMatch(
          /Couldn’t load species/,
        ),
      );
      expect(
        screen.queryByRole("button", { name: /^species ·/ }),
      ).not.toBeInTheDocument();
      expect(latest.library.species).toBeUndefined();
    });
  });
});
