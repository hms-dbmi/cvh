import { describe, expect, it } from "vitest";
import type { CfdbCollection, CfdbFile } from "@/api/cfdb";
import { fileTags, libraryTagValue } from "./libraryTags";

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
});
