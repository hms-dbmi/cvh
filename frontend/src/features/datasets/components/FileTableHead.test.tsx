import Table from "@mui/material/Table";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { FileTableHead } from "./CfdbFileTable";

const hoverSelectAll = async (props: {
  selectableCount: number;
  selectedCount: number;
  atLimit?: boolean;
}) => {
  render(
    <Table>
      <FileTableHead onToggleAll={() => {}} {...props} />
    </Table>,
  );
  // The tooltip's wrapper: a disabled checkbox itself takes no pointer events.
  const box = screen
    .getByRole("checkbox", { name: "Select all available files" })
    .closest(".MuiCheckbox-root");
  await userEvent.hover(box?.parentElement as HTMLElement);
  return screen.findByRole("tooltip");
};

describe("FileTableHead's select-all tooltip", () => {
  it("says the click deselects once the selection is full", async () => {
    expect(
      await hoverSelectAll({
        selectableCount: 150,
        selectedCount: 100,
        atLimit: true,
      }),
    ).toHaveTextContent("Deselect all.");
  });

  it("says so when nothing here can be visualized", async () => {
    expect(
      await hoverSelectAll({ selectableCount: 0, selectedCount: 0 }),
    ).toHaveTextContent("None of these files can be visualized.");
  });
});
