import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CfdbFile } from "@/api/cfdb";
import { useSnackbarStore } from "@/components/Snackbar/useSnackbarStore";
import {
  EMPTY_TAG_EDITS,
  fileTags,
  type TagEdits,
  withFetched,
} from "../libraryTags";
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

// The strip with its edits and files kept, as the library dialog keeps them,
// merging fetched records the way the dialog does.
let latest: TagEdits = EMPTY_TAG_EDITS;
let latestFiles: CfdbFile[] = files;
const byId = (list: CfdbFile[]) => new Map(list.map((f) => [f.localId, f]));
function Strip({ initial = files }: { initial?: CfdbFile[] }) {
  const [edits, setEdits] = useState(EMPTY_TAG_EDITS);
  const [selected, setSelected] = useState(() => byId(initial));
  latest = edits;
  latestFiles = [...selected.values()];
  return (
    <>
      {/* Stand in for ticking and unticking rows in the table. */}
      <button
        type="button"
        onClick={() =>
          setSelected((prev) =>
            byId([
              ...prev.values(),
              ...files.filter((f) => !prev.has(f.localId)),
            ]),
          )
        }
      >
        Select the rest
      </button>
      <button
        type="button"
        onClick={() =>
          setSelected((prev) =>
            byId([...prev.values()].filter((f) => f.localId !== "b")),
          )
        }
      >
        Unselect b
      </button>
      <TagStrip
        files={[...selected.values()]}
        tagging={{
          edits,
          onChange: setEdits,
          workspaceTags: [],
          onFilesChange: (fetched) =>
            setSelected((prev) => withFetched(prev, fetched)),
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

  it("collapses to its title", async () => {
    render(<Strip />);
    const header = screen.getByRole("button", { name: "Tags" });
    expect(header).toHaveAttribute("aria-expanded", "true");

    await userEvent.click(header);
    expect(header).toHaveAttribute("aria-expanded", "false");
    // Hidden once closed, so out of the accessibility tree.
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: /^biosample ·/ }),
      ).not.toBeInTheDocument(),
    );
  });

  it("says what it's for before anything is selected", () => {
    render(<Strip initial={[]} />);
    expect(screen.getByText("Tags")).toBeInTheDocument();
    expect(
      screen.getByText("Select datasets to see and edit their tags."),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Add Tag" }),
    ).not.toBeInTheDocument();
  });

  it("turns a tag off when all its values are left out, and on when one returns", async () => {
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
    expect(
      screen.getByRole("checkbox", { name: "Apply biosample" }),
    ).not.toBeChecked();

    await openKey("biosample");
    await userEvent.click(
      within(editor()).getByRole("checkbox", { name: "Apply K562" }),
    );
    await userEvent.click(
      within(editor()).getByRole("button", { name: "Done" }),
    );
    expect(sent()[1]).toContainEqual({ key: "biosample", tag: "K562" });
    expect(
      screen.getByRole("checkbox", { name: "Apply biosample" }),
    ).toBeChecked();
  });

  it("shows a tag off only while the selection's values are all left out", async () => {
    render(<Strip />);
    // Only a, the IMR-90 file, selected; leave its value out.
    await userEvent.click(screen.getByRole("button", { name: "Unselect b" }));
    await openKey("biosample");
    await userEvent.click(
      within(editor()).getByRole("checkbox", { name: "Apply IMR-90" }),
    );
    await userEvent.click(
      within(editor()).getByRole("button", { name: "Done" }),
    );
    expect(
      screen.getByRole("checkbox", { name: "Apply biosample" }),
    ).not.toBeChecked();

    // b's K562 was never left out, so selecting it tags it.
    await userEvent.click(
      screen.getByRole("button", { name: "Select the rest" }),
    );
    expect(
      screen.getByRole("checkbox", { name: "Apply biosample" }),
    ).toBeChecked();
    expect(sent()[1]).toContainEqual({ key: "biosample", tag: "K562" });
    expect(sent()[0].some((t) => t.key === "biosample")).toBe(false);
  });

  it("brings a tag's values back when it's ticked with none left", async () => {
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

    await userEvent.click(
      screen.getByRole("checkbox", { name: "Apply biosample" }),
    );
    // Each file's own value: a is IMR-90, b is K562.
    expect(sent()[0]).toContainEqual({ key: "biosample", tag: "IMR-90" });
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
      within(editor()).getByRole("button", { name: "Reset to ENCODE Values" }),
    );
    await userEvent.click(
      within(editor()).getByRole("button", { name: "Done" }),
    );
    expect(sent()[0]).toContainEqual({ key: "lab", tag: "Some Lab" });
  });

  it("has nothing to reset until something differs from the library", async () => {
    render(<Strip />);
    await openKey("biosample");
    expect(
      within(editor()).getByRole("button", { name: "Reset to ENCODE Values" }),
    ).toBeDisabled();
  });

  it("keeps values left out through a reset, in view or not", async () => {
    render(<Strip />);
    await openKey("biosample");
    await userEvent.click(
      within(editor()).getByRole("checkbox", { name: "Apply K562" }),
    );
    await userEvent.click(
      within(editor()).getByRole("button", { name: "Done" }),
    );

    // Reset with b, the K562 file, out of the selection.
    await userEvent.click(screen.getByRole("button", { name: "Unselect b" }));
    await openKey("biosample");
    const imr90 = within(editor()).getByRole("textbox", {
      name: "Tag for IMR-90",
    });
    await userEvent.clear(imr90);
    await userEvent.type(imr90, "X");
    await userEvent.click(
      within(editor()).getByRole("button", { name: "Reset to ENCODE Values" }),
    );
    await userEvent.click(
      within(editor()).getByRole("button", { name: "Done" }),
    );

    await userEvent.click(
      screen.getByRole("button", { name: "Select the rest" }),
    );
    expect(sent()[0]).toContainEqual({ key: "biosample", tag: "IMR-90" });
    expect(sent()[1].some((t) => t.key === "biosample")).toBe(false);
  });

  it("resets values the selection no longer has, too", async () => {
    render(<Strip />);
    await openKey("biosample");
    const k562 = within(editor()).getByRole("textbox", {
      name: "Tag for K562",
    });
    await userEvent.clear(k562);
    await userEvent.type(k562, "X");
    await userEvent.click(
      within(editor()).getByRole("button", { name: "Done" }),
    );

    // Reset with b, the K562 file, out of the selection.
    await userEvent.click(screen.getByRole("button", { name: "Unselect b" }));
    await openKey("biosample");
    // Nothing in view differs from ENCODE, but the hidden K562 edit does.
    expect(
      within(editor()).getByRole("button", { name: "Reset to ENCODE Values" }),
    ).toBeEnabled();
    await userEvent.click(
      within(editor()).getByRole("button", { name: "Reset to ENCODE Values" }),
    );
    await userEvent.click(
      within(editor()).getByRole("button", { name: "Done" }),
    );

    // Stored as untouched, as before Reset moved into the dialog.
    expect(latest.library.biosample?.values).toEqual({});

    await userEvent.click(
      screen.getByRole("button", { name: "Select the rest" }),
    );
    expect(sent()[1]).toContainEqual({ key: "biosample", tag: "K562" });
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
      within(editor()).getByRole("button", { name: "Edit Assay Tag" }),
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

    it("lets a picked field with no values be unticked", async () => {
      fetchMock.mockImplementation(() => answer());
      render(<Strip />);
      await pick("species");
      await screen.findByRole("button", { name: /^species · 0 values/ });

      const box = screen.getByRole("checkbox", { name: "Apply species" });
      expect(box).toBeChecked();
      await userEvent.click(box);
      expect(box).not.toBeChecked();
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
      // The heading names where the fields come from.
      expect(screen.getByText("From ENCODE metadata")).toBeVisible();
      // So do fields this library (ENCODE) doesn't fill in.
      expect(
        screen.queryByRole("menuitem", { name: "assay info" }),
      ).not.toBeInTheDocument();
      expect(
        screen.getByRole("menuitem", { name: "analyte class" }),
      ).toBeVisible();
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

    // cfdb answers that wait until the test lets them through; each call
    // gets its own response, since a body can only be read once.
    const deferred = () => {
      let release: () => void = () => {};
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      return { answer: () => gate.then(() => answer("Homo sapiens")), release };
    };

    it("leaves out a file unticked while its fields loaded", async () => {
      const pending = deferred();
      fetchMock.mockImplementation(pending.answer);
      render(<Strip />);
      await pick("species");

      await userEvent.click(screen.getByRole("button", { name: "Unselect b" }));
      pending.release();

      await screen.findByRole("button", { name: /^species · 1 value/ });
      expect(latestFiles.map((f) => f.localId)).toEqual(["a"]);
    });

    it("fetches newly selected files alongside a running fetch", async () => {
      const first = deferred();
      fetchMock
        .mockImplementationOnce(first.answer)
        .mockImplementation(() => answer("Homo sapiens"));
      render(<Strip initial={[files[0]]} />);
      await pick("species");

      await userEvent.click(
        screen.getByRole("button", { name: "Select the rest" }),
      );
      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
      // The first carries on; only the new file is asked for.
      expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(false);
      expect(
        JSON.parse(fetchMock.mock.calls[1][1].body).variables.input,
      ).toEqual([{ localId: ["b"] }]);

      first.release();
      await vi.waitFor(() =>
        expect(
          sent().map((tags) => tags.find((t) => t.key === "species")),
        ).toEqual([
          { key: "species", tag: "Homo sapiens" },
          { key: "species", tag: "Homo sapiens" },
        ]),
      );
    });

    it("cancels a field's fetch when it's unticked while loading", async () => {
      const pending = deferred();
      fetchMock.mockImplementation(pending.answer);
      render(<Strip />);
      await pick("species");
      await screen.findByRole("button", { name: /^species · loading/ });

      await userEvent.click(
        screen.getByRole("checkbox", { name: "Apply species" }),
      );

      expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(true);
      expect(latest.library.species?.on).toBe(false);
    });

    it("cancels a fetch for a field with every value left out", async () => {
      const second = deferred();
      fetchMock
        .mockImplementationOnce(() => answer("Homo sapiens"))
        .mockImplementation(second.answer);
      render(<Strip initial={[files[0]]} />);
      await pick("species");
      await screen.findByRole("button", { name: /^species · 1 value/ });
      await openKey("species");
      await userEvent.click(
        within(editor()).getByRole("checkbox", { name: "Apply Homo sapiens" }),
      );
      await userEvent.click(
        within(editor()).getByRole("button", { name: "Done" }),
      );

      await userEvent.click(
        screen.getByRole("button", { name: "Select the rest" }),
      );
      // Ticked from the first render, before the fetch starts: no flicker.
      const box = screen.getByRole("checkbox", { name: "Apply species" });
      expect(box).toBeChecked();
      await screen.findByRole("button", { name: /^species · loading/ });
      await userEvent.click(box);

      expect(fetchMock.mock.calls[1][1].signal.aborted).toBe(true);
      expect(latest.library.species?.on).toBe(false);
    });

    it("keeps a field with every value left out ticked while a file failed to load it", async () => {
      fetchMock
        .mockImplementationOnce(() => answer("Homo sapiens"))
        .mockRejectedValue(new Error("cfdb is down"));
      render(<Strip initial={[files[0]]} />);
      await pick("species");
      await screen.findByRole("button", { name: /^species · 1 value/ });
      await openKey("species");
      await userEvent.click(
        within(editor()).getByRole("checkbox", { name: "Apply Homo sapiens" }),
      );
      await userEvent.click(
        within(editor()).getByRole("button", { name: "Done" }),
      );

      await userEvent.click(
        screen.getByRole("button", { name: "Select the rest" }),
      );
      await screen.findByRole("button", { name: /^species · 0 values/ });
      // Still fetched for b, so it shows ticked; unticking turns it off.
      const box = screen.getByRole("checkbox", { name: "Apply species" });
      expect(box).toBeChecked();
      await userEvent.click(box);
      expect(latest.library.species?.on).toBe(false);
    });

    it("doesn't fetch a picked field that's turned off", async () => {
      fetchMock.mockImplementation(() => answer("Homo sapiens"));
      render(<Strip initial={[files[0]]} />);
      await pick("species");
      await screen.findByRole("button", { name: /^species · 1 value/ });

      await userEvent.click(
        screen.getByRole("checkbox", { name: "Apply species" }),
      );
      await userEvent.click(
        screen.getByRole("button", { name: "Select the rest" }),
      );

      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("keeps a pick that loaded for some files when others fail", async () => {
      fetchMock
        .mockImplementationOnce(() => answer("Homo sapiens"))
        .mockImplementation(() =>
          Promise.reject(new TypeError("Failed to fetch")),
        );
      render(<Strip initial={[files[0]]} />);
      await pick("species");
      await screen.findByRole("button", { name: /^species · 1 value/ });

      await userEvent.click(
        screen.getByRole("button", { name: "Select the rest" }),
      );

      await vi.waitFor(() =>
        expect(useSnackbarStore.getState().message?.message).toBe(
          "Couldn’t load species for every selected file. Untick it and tick again to retry.",
        ),
      );
      expect(latest.library.species?.on).toBe(true);
    });

    it("doesn't retry a failed file until the field is ticked again", async () => {
      fetchMock
        .mockImplementationOnce(() => answer("Homo sapiens"))
        .mockImplementation(() =>
          Promise.reject(new TypeError("Failed to fetch")),
        );
      render(<Strip initial={[files[0]]} />);
      await pick("species");
      await screen.findByRole("button", { name: /^species · 1 value/ });
      await userEvent.click(
        screen.getByRole("button", { name: "Select the rest" }),
      );
      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));

      // Give a retry loop time to show itself.
      await new Promise((resolve) => setTimeout(resolve, 200));
      expect(fetchMock).toHaveBeenCalledTimes(2);

      const apply = screen.getByRole("checkbox", { name: "Apply species" });
      await userEvent.click(apply);
      await userEvent.click(apply);
      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
      await new Promise((resolve) => setTimeout(resolve, 200));
      expect(fetchMock).toHaveBeenCalledTimes(3);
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
          /Couldn’t load species from ENCODE/,
        ),
      );
      expect(
        screen.queryByRole("button", { name: /^species ·/ }),
      ).not.toBeInTheDocument();
      expect(latest.library.species).toBeUndefined();
    });
  });
});
