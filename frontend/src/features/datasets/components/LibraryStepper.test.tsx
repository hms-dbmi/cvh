import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import LibraryStepper from "./LibraryStepper";

describe("LibraryStepper", () => {
  it("marks done steps and the current one", () => {
    render(
      <LibraryStepper
        steps={[
          { label: "Choose library", state: "done" },
          { label: "Find files", state: "active", detail: "12 Files Matched" },
          { label: "Select files", state: "todo" },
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
