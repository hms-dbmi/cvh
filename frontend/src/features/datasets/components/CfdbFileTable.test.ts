import { describe, expect, it } from "vitest";
import type { CfdbFile } from "@/api/cfdb";
import { nextSort, sortFiles, toggleAllInView } from "./CfdbFileTable";

const ids = (from: number, to: number) =>
  Array.from({ length: to - from }, (_, i) => `f${from + i}`);
// Selections keep each file by its ID; the ID stands in for the file here.
const rows = (list: string[]) => list.map((id): [string, string] => [id, id]);
const picked = (list: string[]) => new Map(rows(list));

describe("toggleAllInView", () => {
  it("ticks the rows in view up to the limit, keeping earlier picks", () => {
    const { next, leftOut } = toggleAllInView(
      picked(["picked"]),
      rows(ids(0, 5)),
      3,
    );
    expect([...next.keys()]).toEqual(["picked", "f0", "f1"]);
    expect(leftOut).toBe(3);
  });

  it("ticks every row in view when they fit", () => {
    const { next, leftOut } = toggleAllInView(picked([]), rows(ids(0, 3)), 100);
    expect(next.size).toBe(3);
    expect(leftOut).toBe(0);
  });

  it("unticks only the rows in view once they're all ticked", () => {
    const { next } = toggleAllInView(
      picked(["hidden", "f0", "f1"]),
      rows(["f0", "f1"]),
      100,
    );
    expect([...next.keys()]).toEqual(["hidden"]);
  });

  it("unticks the rows in view when the limit is reached", () => {
    // A full selection made under another filter stays, apart from the
    // rows in view.
    const full = picked([...ids(0, 2), "f9"]);
    const { next, leftOut } = toggleAllInView(full, rows(ids(8, 10)), 3);
    expect([...next.keys()]).toEqual(["f0", "f1"]);
    expect(leftOut).toBe(0);
  });

  it("reports the rows in view as left out at the limit when none are ticked", () => {
    const full = picked(ids(0, 3));
    const { next, leftOut } = toggleAllInView(full, rows(ids(5, 7)), 3);
    expect(next).toEqual(full);
    expect(leftOut).toBe(2);
  });
});

const file = (filename: string, assay?: string) =>
  ({
    localId: filename,
    filename,
    assayType: assay ? { id: assay, name: assay } : undefined,
  }) as unknown as CfdbFile;
const names = (files: CfdbFile[]) => files.map((f) => f.filename);

describe("sortFiles", () => {
  const files = [file("track10"), file("Track2"), file("track1")];

  it("sorts by name, numbers in order and case aside", () => {
    expect(names(sortFiles(files, { key: "name", dir: "asc" }))).toEqual([
      "track1",
      "Track2",
      "track10",
    ]);
    expect(names(sortFiles(files, { key: "name", dir: "desc" }))).toEqual([
      "track10",
      "Track2",
      "track1",
    ]);
  });

  it("puts files without a value last either way", () => {
    const mixed = [file("a"), file("b", "Hi-C"), file("c", "ChIP-seq")];
    for (const dir of ["asc", "desc"] as const) {
      const sorted = names(sortFiles(mixed, { key: "assay", dir }));
      expect(sorted[sorted.length - 1]).toBe("a");
    }
  });

  it("leaves the list alone without a sort", () => {
    expect(sortFiles(files, null)).toBe(files);
  });
});

describe("nextSort", () => {
  it("sorts a new column ascending and flips the same one", () => {
    expect(nextSort(null, "name")).toEqual({ key: "name", dir: "asc" });
    expect(nextSort({ key: "name", dir: "asc" }, "name")).toEqual({
      key: "name",
      dir: "desc",
    });
    expect(nextSort({ key: "name", dir: "desc" }, "type")).toEqual({
      key: "type",
      dir: "asc",
    });
  });
});
