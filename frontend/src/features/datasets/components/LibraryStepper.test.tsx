import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import LibraryStepper, { librarySteps } from "./LibraryStepper";

const ids = (n: number) => Array.from({ length: n }, (_, i) => `f${i}`);
const states = (steps: ReturnType<typeof librarySteps>) =>
  steps.map((step) => step.state);

describe("librarySteps", () => {
  it("starts Browse at selecting, since its files are listed at once", () => {
    const none = librarySteps({
      tab: "browse",
      selectingIds: null,
      exploreFileIds: null,
      selectedCount: 0,
    });
    expect(states(none)).toEqual(["done", "done", "active", "todo"]);
    expect(none[2].detail).toBe("0 Datasets Selected");

    const picked = librarySteps({
      tab: "browse",
      selectingIds: null,
      exploreFileIds: null,
      selectedCount: 100,
    });
    expect(states(picked)).toEqual(["done", "done", "done", "active"]);
    expect(picked[2].detail).toBe("100 Datasets Selected (limit)");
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
