import Table from "@mui/material/Table";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { FileTableHead } from "./CfdbFileTable";

const renderHead = (props: {
  selectableCount: number;
  selectedCount: number;
  atLimit?: boolean;
}) => {
  render(
    <Table>
      <FileTableHead onToggleAll={() => {}} {...props} />
    </Table>,
  );
  return screen.getByRole("checkbox", { name: /files shown$/ });
};

const hoverSelectAll = async (props: Parameters<typeof renderHead>[0]) => {
  // The tooltip's wrapper: a disabled checkbox itself takes no pointer events.
  const box = renderHead(props).closest(".MuiCheckbox-root");
  await userEvent.hover(box?.parentElement as HTMLElement);
  return screen.findByRole("tooltip");
};

describe("FileTableHead's select-all checkbox", () => {
  it("says it selects up to the limit", async () => {
    expect(
      await hoverSelectAll({ selectableCount: 150, selectedCount: 0 }),
    ).toHaveTextContent("Select the files shown, up to 100 at a time.");
  });

  it("deselects the files shown once the selection is full", async () => {
    const tooltip = await hoverSelectAll({
      selectableCount: 150,
      selectedCount: 40,
      atLimit: true,
    });
    expect(tooltip).toHaveTextContent("Deselect the files shown.");
    expect(
      screen.getByRole("checkbox", { name: "Deselect the files shown" }),
    ).toBeEnabled();
  });

  it("is off at the limit when none of the files shown are selected", async () => {
    const tooltip = await hoverSelectAll({
      selectableCount: 150,
      selectedCount: 0,
      atLimit: true,
    });
    expect(tooltip).toHaveTextContent("You can add up to 100 files at a time.");
    expect(
      screen.getByRole("checkbox", { name: "Select the files shown" }),
    ).toBeDisabled();
  });

  it("says so when nothing here can be visualized", async () => {
    expect(
      await hoverSelectAll({ selectableCount: 0, selectedCount: 0 }),
    ).toHaveTextContent("None of these files can be visualized.");
  });
});
