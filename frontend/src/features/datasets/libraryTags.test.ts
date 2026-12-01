import { describe, expect, it } from "vitest";
import type { CfdbCollection, CfdbFile } from "@/api/cfdb";
import {
  appliedKeys,
  distinctTagCount,
  EMPTY_TAG_EDITS,
  fileTags,
  libraryTagValue,
  repeatedKeys,
  suggestedSetTag,
  type TagEdits,
  valueCounts,
} from "./libraryTags";

const collection = (fields: Partial<CfdbCollection> = {}): CfdbCollection => ({
  localId: "c1",
  name: "Collection",
  ...fields,
});

const file = (fields: Partial<CfdbFile> = {}): CfdbFile => ({
  localId: "f1",
  filename: "f1.bigWig",
  dcc: { id: "d", dccName: "ENCODE", dccAbbreviation: "ENCODE" },
  ...fields,
});

const chipSeq = file({
  assayType: { id: "a", name: "ChIP-seq" },
  outputType: "signal of unique reads",
  collections: [
    collection({
      experimentTarget: "CTCF",
      experimentType: "TF ChIP-seq",
      lab: "Some Lab",
      biosamples: [{ anatomy: { name: "IMR-90" } }],
    }),
  ],
});

describe("libraryTagValue", () => {
  it("reads the biosample from the collection's biosamples first", () => {
    const f = file({
      collections: [
        collection({
          anatomy: [{ name: "lung" }],
          biosamples: [{ anatomy: null }, { anatomy: { name: "IMR-90" } }],
        }),
      ],
    });
    expect(libraryTagValue(f, "biosample")).toBe("IMR-90");
  });

  it("falls back to the collection's anatomy", () => {
    const f = file({
      collections: [
        collection({ anatomy: [{ name: "lung" }], biosamples: [] }),
      ],
    });
    expect(libraryTagValue(f, "biosample")).toBe("lung");
  });

  it("keeps long values whole, trimmed", () => {
    const name =
      "activated CD4-positive, CD25-positive, alpha-beta regulatory T cell";
    const f = file({ outputType: `  ${name}  ` });
    expect(libraryTagValue(f, "output")).toBe(name);
  });

  it("cuts values over 255 characters without a trailing space", () => {
    // The cut lands just after a space.
    const f = file({ outputType: `${"x".repeat(254)} yz` });
    expect(libraryTagValue(f, "output")).toBe("x".repeat(254));
  });

  it("returns null for a missing or blank value", () => {
    expect(libraryTagValue(file(), "assay")).toBeNull();
    expect(libraryTagValue(file({ outputType: "  " }), "output")).toBeNull();
  });
});

describe("fileTags", () => {
  it("tags by assay, biosample, output and target, in that order", () => {
    expect(fileTags(chipSeq)).toEqual([
      { key: "assay", tag: "ChIP-seq" },
      { key: "biosample", tag: "IMR-90" },
      { key: "output", tag: "signal of unique reads" },
      { key: "target", tag: "CTCF" },
    ]);
  });

  it("leaves out keys the file has no value for", () => {
    expect(fileTags(file({ assayType: { id: "a", name: "Hi-C" } }))).toEqual([
      { key: "assay", tag: "Hi-C" },
    ]);
  });

  it("leaves out keys turned off and adds ones turned on", () => {
    const edits: TagEdits = {
      library: {
        output: { key: "output", on: false, values: {} },
        lab: { key: "lab", on: true, values: {} },
      },
      custom: [],
    };
    expect(fileTags(chipSeq, edits).map((t) => t.key)).toEqual([
      "assay",
      "biosample",
      "target",
      "lab",
    ]);
  });

  it("renames keys and values, and skips values turned off", () => {
    const edits: TagEdits = {
      library: {
        biosample: {
          key: "cell line",
          on: true,
          values: { "IMR-90": { on: true, tag: "IMR90" } },
        },
        assay: {
          key: "assay",
          on: true,
          values: { "ChIP-seq": { on: false, tag: "ChIP-seq" } },
        },
      },
      custom: [],
    };
    const tags = fileTags(chipSeq, edits);
    expect(tags).toContainEqual({ key: "cell line", tag: "IMR90" });
    expect(tags.some((t) => t.key === "assay")).toBe(false);
  });

  it("adds custom tags that are on, trimmed, and each pair once", () => {
    const edits: TagEdits = {
      library: { assay: { key: "set", on: true, values: {} } },
      custom: [
        { key: " set ", tag: " ChIP-seq ", on: true },
        { key: "batch", tag: "2", on: false },
        { key: "", tag: "no key", on: true },
      ],
    };
    const sets = fileTags(chipSeq, edits).filter((t) => t.key === "set");
    expect(sets).toEqual([{ key: "set", tag: "ChIP-seq" }]);
  });
});

const imr90 = (assay: string) =>
  file({
    assayType: { id: "a", name: assay },
    collections: [collection({ anatomy: [{ name: "IMR-90" }] })],
  });

describe("cfdb values that name Object members", () => {
  it("treats a value like constructor as any other", () => {
    const f = file({ assayType: { id: "a", name: "constructor" } });
    expect(fileTags(f)).toEqual([{ key: "assay", tag: "constructor" }]);
    expect(distinctTagCount([f], "assay", EMPTY_TAG_EDITS)).toBe(1);
  });
});

describe("counts", () => {
  const files = [imr90("ChIP-seq"), imr90("Bru-seq"), imr90("ChIP-seq")];

  it("counts files per library value", () => {
    expect([...valueCounts(files, "assay")]).toEqual([
      ["ChIP-seq", 2],
      ["Bru-seq", 1],
    ]);
  });

  it("counts two values renamed alike as one tag", () => {
    expect(distinctTagCount(files, "assay", EMPTY_TAG_EDITS)).toBe(2);
    const merged: TagEdits = {
      library: {
        assay: {
          key: "assay",
          on: true,
          values: { "Bru-seq": { on: true, tag: "ChIP-seq" } },
        },
      },
      custom: [],
    };
    expect(distinctTagCount(files, "assay", merged)).toBe(1);
  });
});

describe("appliedKeys", () => {
  const edits: TagEdits = {
    library: { biosample: { key: "Cell Line", on: true, values: {} } },
    custom: [{ key: "Set", tag: "a", on: true }],
  };

  it("lists the keys the files would be tagged with, normalized", () => {
    expect([...appliedKeys([imr90("Hi-C")], edits)].sort()).toEqual([
      "assay",
      "cell line",
      "set",
    ]);
  });

  it("leaves out the tag being edited", () => {
    expect(appliedKeys([imr90("Hi-C")], edits, 0).has("set")).toBe(false);
    expect(
      appliedKeys([imr90("Hi-C")], edits, "biosample").has("cell line"),
    ).toBe(false);
  });
});

describe("repeatedKeys", () => {
  it("names titles more than one applied tag uses", () => {
    const edits: TagEdits = {
      library: { biosample: { key: "Assay", on: true, values: {} } },
      custom: [{ key: "lab", tag: "a", on: true }],
    };
    expect(repeatedKeys([imr90("Hi-C")], edits)).toEqual(["assay"]);
  });

  it("counts a library tag only while it's on", () => {
    // A custom tag titled like a library tag that's off is fine, until the
    // library tag is turned on.
    const custom = [{ key: "lab", tag: "a", on: true }];
    const withLab = file({
      collections: [collection({ lab: "Some Lab" })],
    });
    expect(repeatedKeys([withLab], { library: {}, custom })).toEqual([]);
    const labOn: TagEdits = {
      library: { lab: { key: "lab", on: true, values: {} } },
      custom,
    };
    expect(repeatedKeys([withLab], labOn)).toEqual(["lab"]);
  });
});

describe("suggestedSetTag", () => {
  it("names a selection by its most common biosample and assay", () => {
    expect(
      suggestedSetTag([imr90("Bru-seq"), imr90("ChIP-seq"), imr90("ChIP-seq")]),
    ).toBe("IMR-90 ChIP-seq");
  });

  it("takes the first seen on a tie, and is empty with nothing to go on", () => {
    expect(suggestedSetTag([imr90("Bru-seq"), imr90("ChIP-seq")])).toBe(
      "IMR-90 Bru-seq",
    );
    expect(suggestedSetTag([file()])).toBe("");
  });
});
