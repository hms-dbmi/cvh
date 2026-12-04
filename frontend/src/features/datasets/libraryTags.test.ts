import { afterEach, describe, expect, it, vi } from "vitest";
import type { CfdbCollection, CfdbFile } from "@/api/cfdb";
import {
  appliedKeys,
  distinctTagCount,
  EMPTY_TAG_EDITS,
  editAfterEditor,
  fetchLibraryFields,
  fileTags,
  libraryTagValue,
  needsFields,
  pickableFields,
  pickedFields,
  repeatedKeys,
  resolveLibraryKey,
  suggestedSetTag,
  type TagEdits,
  valueCounts,
  withFetched,
  withPickedFields,
  withValuesOn,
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

describe("on-demand library fields", () => {
  it("reads species from the collection's subjects, else its biosamples'", () => {
    const fromCollection = file({
      collections: [
        collection({ subjects: [{ taxonomy: { name: "Homo sapiens" } }] }),
      ],
    });
    const fromBiosample = file({
      collections: [
        collection({
          biosamples: [{ subjects: [{ taxonomy: { name: "Mus musculus" } }] }],
        }),
      ],
    });
    expect(libraryTagValue(fromCollection, "species")).toBe("Homo sapiens");
    expect(libraryTagValue(fromBiosample, "species")).toBe("Mus musculus");
  });

  it("reads 4DN's replicate 1, as 1", () => {
    expect(
      libraryTagValue(file({ biologicalReplicates: "1," }), "replicate"),
    ).toBe("1");
    expect(
      libraryTagValue(file({ biologicalReplicates: "1, 2" }), "replicate"),
    ).toBe("1, 2");
  });

  it("reads the other fields where cfdb keeps them", () => {
    const f = file({
      dataType: { name: "Plot" },
      assayInfo: "MboI",
      condition: "LaminB1-Dam",
      outputTypeDetail: "narrowPeak",
      genomeAnnotation: "V29",
      collections: [collection({ analyteClass: "RNA" })],
    });
    expect(
      [
        "analyte class",
        "data type",
        "assay info",
        "condition",
        "output detail",
        "genome annotation",
      ].map((key) => libraryTagValue(f, key)),
    ).toEqual(["RNA", "Plot", "MboI", "LaminB1-Dam", "narrowPeak", "V29"]);
  });

  it("leaves a key it doesn't know off", () => {
    expect(resolveLibraryKey(EMPTY_TAG_EDITS, "not a field").on).toBe(false);
  });

  it("sends a picked field in catalog order, after the ones every listing has", () => {
    const f = file({
      ...chipSeq,
      collections: [
        collection({
          ...chipSeq.collections?.[0],
          analyteClass: "DNA",
        }),
      ],
    });
    const edits: TagEdits = {
      library: {
        "analyte class": { key: "analyte class", on: true, values: {} },
      },
      custom: [{ key: "set", tag: "a", on: true }],
    };
    expect(fileTags(f, edits).map((t) => t.key)).toEqual([
      "assay",
      "biosample",
      "output",
      "target",
      "analyte class",
      "set",
    ]);
  });

  it("knows which picked fields a file still needs", () => {
    const edits: TagEdits = {
      library: {
        species: { key: "species", on: true, values: {} },
        lab: { key: "lab", on: true, values: {} },
      },
      custom: [],
    };
    // Lab comes with every listing, so it isn't fetched on demand.
    expect(pickedFields(edits)).toEqual(["species"]);
    // Nor is a picked field that's turned off.
    expect(
      pickedFields({
        library: { species: { key: "species", on: false, values: {} } },
        custom: [],
      }),
    ).toEqual([]);
    expect(needsFields(file(), ["species"])).toBe(true);
    expect(needsFields(file({ fetchedFields: ["species"] }), ["species"])).toBe(
      false,
    );
  });
});

describe("withFetched", () => {
  it("replaces selected files and leaves out ones unticked meanwhile", () => {
    const selected = new Map([["a", file({ localId: "a" })]]);
    const next = withFetched(selected, [
      file({ localId: "a", condition: "x" }),
      file({ localId: "gone", condition: "y" }),
    ]);
    expect([...next.keys()]).toEqual(["a"]);
    expect(next.get("a")?.condition).toBe("x");
  });
});

describe("pickableFields", () => {
  const from = (dccAbbreviation: string) =>
    file({ dcc: { id: "d", dccName: dccAbbreviation, dccAbbreviation } });
  const keys = (files: CfdbFile[], edits = EMPTY_TAG_EDITS) =>
    pickableFields(files, edits).map((field) => field.key);

  it("offers only the fields the library fills in", () => {
    expect(keys([from("ENCODE")])).toEqual([
      "species",
      "analyte class",
      "replicate",
      "data type",
      "output detail",
      "genome annotation",
    ]);
    expect(keys([from("4DN_DCIC")])).toEqual([
      "species",
      "replicate",
      "data type",
      "assay info",
      "condition",
      "output detail",
    ]);
  });

  it("leaves out fields already picked", () => {
    const edits: TagEdits = {
      library: { species: { key: "species", on: true, values: {} } },
      custom: [],
    };
    expect(keys([from("ENCODE")], edits)).not.toContain("species");
  });
});

describe("fetchLibraryFields", () => {
  afterEach(() => vi.unstubAllGlobals());

  // cfdb answers with these files, whatever was asked.
  const answer = (items: CfdbFile[]) => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(Response.json({ data: { files: { items } } })),
    );
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  };
  const in4dn = (fields: Partial<CfdbFile>) =>
    file({
      dcc: { id: "dcc:4dn", dccName: "4DN", dccAbbreviation: "4DN_DCIC" },
      ...fields,
    });

  it("keeps a file's own record when another library has the same ID", async () => {
    answer([
      file({ localId: "a", biologicalReplicates: "1" }),
      in4dn({ localId: "a", filename: "other.bam", biologicalReplicates: "9" }),
    ]);

    const [fetched] = await fetchLibraryFields(
      [file({ localId: "a" })],
      ["replicate"],
    );

    expect(fetched.filename).toBe("f1.bigWig");
    expect(fetched.biologicalReplicates).toBe("1");
  });

  it("takes what cfdb could answer when it errors on some records", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve(
          Response.json({
            data: {
              files: {
                items: [
                  file({ localId: "a", biologicalReplicates: "1" }),
                  file({ localId: "b", biologicalReplicates: null }),
                ],
              },
            },
            errors: [{ message: "bad value", path: ["files", "items", 1] }],
          }),
        ),
      ),
    );

    const fetched = await fetchLibraryFields(
      [file({ localId: "a" }), file({ localId: "b" })],
      ["replicate"],
    );

    expect(fetched.map((f) => libraryTagValue(f, "replicate"))).toEqual([
      "1",
      null,
    ]);
    // Both count as fetched, so the strip and the add don't keep asking.
    expect(fetched.every((f) => f.fetchedFields?.includes("replicate"))).toBe(
      true,
    );
  });

  it("fetches at add time only the files missing a picked field that's on", async () => {
    const fetchMock = answer([
      file({ localId: "b", biologicalReplicates: "2" }),
    ]);
    const on: TagEdits = {
      library: { replicate: { key: "replicate", on: true, values: {} } },
      custom: [],
    };
    const loaded = file({ localId: "a", fetchedFields: ["replicate"] });

    const files = await withPickedFields([loaded, file({ localId: "b" })], on);
    expect(files.map((f) => f.biologicalReplicates)).toEqual([undefined, "2"]);
    expect(
      JSON.parse(
        (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1]
          .body as string,
      ).variables.input,
    ).toEqual([{ localId: ["b"] }]);

    // A picked field that's turned off isn't fetched.
    const off: TagEdits = {
      library: { replicate: { key: "replicate", on: false, values: {} } },
      custom: [],
    };
    await withPickedFields([file({ localId: "c" })], off);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("fetches the fields for the files asked for, and marks them", async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(
        Response.json({
          data: {
            files: {
              items: [
                file({ localId: "a", biologicalReplicates: "2" }),
                // Another library's file with an ID nobody asked for.
                file({ localId: "z", biologicalReplicates: "9" }),
              ],
            },
          },
        }),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const fetched = await fetchLibraryFields(
      [file({ localId: "a" }), file({ localId: "gone", filename: "kept" })],
      ["replicate", "species"],
    );

    const body = JSON.parse(
      (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1]
        .body as string,
    );
    expect(body.variables.input).toEqual([{ localId: ["a", "gone"] }]);
    expect(body.query).toContain("biologicalReplicates");
    expect(body.query).toContain("taxonomy { name }");
    expect(fetched.map((f) => [f.localId, f.biologicalReplicates])).toEqual([
      ["a", "2"],
      // Not in cfdb any more: kept as it was, marked so it isn't asked again.
      ["gone", undefined],
    ]);
    expect(
      fetched.every((f) => f.fetchedFields?.join() === "replicate,species"),
    ).toBe(true);
  });
});

describe("editAfterEditor", () => {
  const row = (source: string, tag = source, on = true) => ({
    source,
    tag,
    on,
  });
  const stored = {
    key: "biosample",
    on: true,
    values: {
      "IMR-90": { on: true, tag: "X" },
      K562: { on: false, tag: "K562" },
      HepG2: { on: false, tag: "liver line" },
      GM12878: { on: true, tag: "lymphoblast" },
    },
  };

  it("keeps renames and left-out values from rows and from before", () => {
    const next = editAfterEditor(stored, {
      key: "cell line",
      rows: [row("IMR-90", "lung"), row("K562")],
      reset: false,
    });
    expect(next.key).toBe("cell line");
    expect(next.values["IMR-90"]).toEqual({ on: true, tag: "lung" });
    expect(next.values.K562).toEqual({ on: true, tag: "K562" });
    expect(next.values.GM12878).toEqual({ on: true, tag: "lymphoblast" });
  });

  it("drops renames on reset but keeps values left out outside the rows", () => {
    const next = editAfterEditor(stored, {
      key: "biosample",
      rows: [row("IMR-90")],
      reset: true,
    });
    expect(next.values).toEqual({
      K562: { on: false, tag: "K562" },
      HepG2: { on: false, tag: "HepG2" },
    });
  });

  it("lets the rows decide after a reset, a value ticked again included", () => {
    const next = editAfterEditor(stored, {
      key: "biosample",
      rows: [row("IMR-90"), row("K562")],
      reset: true,
    });
    expect(next.values.K562).toBeUndefined();
    expect(next.values.HepG2).toEqual({ on: false, tag: "HepG2" });
  });
});

describe("withValuesOn", () => {
  it("ticks the files' values again, leaving other values alone", () => {
    const edit = {
      key: "biosample",
      on: false,
      values: {
        "IMR-90": { on: false, tag: "lung line" },
        HepG2: { on: false, tag: "HepG2" },
      },
    };
    const next = withValuesOn([chipSeq], "biosample", edit);
    expect(next.on).toBe(true);
    expect(next.values["IMR-90"]).toEqual({ on: true, tag: "lung line" });
    expect(next.values.HepG2).toEqual({ on: false, tag: "HepG2" });
  });
});
