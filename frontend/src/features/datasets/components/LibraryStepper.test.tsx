import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import LibraryStepper, { librarySteps, libraryWarning } from "./LibraryStepper";

const ids = (n: number) => Array.from({ length: n }, (_, i) => `f${i}`);
const states = (steps: ReturnType<typeof librarySteps>) =>
  steps.map((step) => step.state);

describe("librarySteps", () => {
  it("has no find step in Browse, since its files are listed at once", () => {
    const none = librarySteps({
      tab: "browse",
      selectingIds: null,
      exploreFileIds: null,
      selectedCount: 0,
    });
    expect(none.map((step) => step.label)).toEqual([
      "Choose library",
      "Select files",
      "Add to workspace",
    ]);
    expect(states(none)).toEqual(["done", "active", "todo"]);
    expect(none[1].detail).toBe("0 Datasets Selected");

    const picked = librarySteps({
      tab: "browse",
      selectingIds: null,
      exploreFileIds: null,
      selectedCount: 100,
    });
    expect(states(picked)).toEqual(["done", "done", "active"]);
    expect(picked[1].detail).toBe("100 Datasets Selected");
  });

  it("finds files in Explore until Continue, then selects", () => {
    const finding = librarySteps({
      tab: "explore",
      selectingIds: null,
      exploreFileIds: ids(12),
      selectedCount: 0,
    });
    expect(states(finding)).toEqual(["done", "active", "todo", "todo"]);
    expect(finding[1].detail).toBe("12 Files Matched");
    expect(finding[2].detail).toBeNull();

    const selecting = librarySteps({
      tab: "explore",
      selectingIds: ids(3),
      exploreFileIds: ids(12),
      selectedCount: 1,
    });
    expect(states(selecting)).toEqual(["done", "done", "done", "active"]);
    // The files copied at Continue, not the chat's latest filter.
    expect(selecting[1].detail).toBe("3 Files Matched");
  });
});

describe("libraryWarning", () => {
  const limit = "You can add up to 100 files at a time.";

  it("asks for more filters while too many files match in Explore", () => {
    expect(
      libraryWarning({
        tab: "explore",
        selectingIds: null,
        exploreFileIds: ids(101),
        selectedCount: 0,
      }),
    ).toMatch(/^Too many files to review/);
  });

  it("says so when Browse reaches the add limit", () => {
    const browse = { tab: "browse", selectingIds: null, exploreFileIds: null };
    expect(
      libraryWarning({ ...browse, tab: "browse", selectedCount: 100 }),
    ).toBe(limit);
    expect(
      libraryWarning({ ...browse, tab: "browse", selectedCount: 99 }),
    ).toBeNull();
  });

  it("stays quiet when Explore selects all its files, leaving none out", () => {
    expect(
      libraryWarning({
        tab: "explore",
        selectingIds: ids(100),
        exploreFileIds: ids(100),
        selectedCount: 100,
      }),
    ).toBeNull();
  });
});

describe("LibraryStepper", () => {
  it("marks done steps and the current one", () => {
    render(
      <LibraryStepper
        steps={[
          { label: "Choose library", state: "done", detail: null },
          { label: "Find files", state: "active", detail: "12 Files Matched" },
          { label: "Select files", state: "todo", detail: null },
        ]}
      />,
    );
    const [choose, find, select] = within(
      screen.getByRole("list", { name: "Adding from the Data Library" }),
    ).getAllByRole("listitem");

    expect(choose).toHaveTextContent("Done:Choose library");
    expect(find).toHaveAttribute("aria-current", "step");
    expect(find).toHaveTextContent("12 Files Matched");
    expect(select).not.toHaveAttribute("aria-current");
    expect(select).toHaveTextContent("3Select files");
  });
});
