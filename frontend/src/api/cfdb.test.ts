import { afterEach, describe, expect, it, vi } from "vitest";
import {
  type CfdbFile,
  fetchCfdbFilesByLocalIds,
  isCfdbFileSupported,
} from "./cfdb";

const file = (format: string, dcc: string) =>
  ({
    fileFormat: { id: format },
    dcc: { dccAbbreviation: dcc },
  }) as CfdbFile;

describe("isCfdbFileSupported", () => {
  it("offers processable files only from libraries cfdb processes", () => {
    expect(isCfdbFileSupported(file("format:2572", "ENCODE"))).toBe(true);
    expect(isCfdbFileSupported(file("format:2572", "4DN_DCIC"))).toBe(true);
    expect(isCfdbFileSupported(file("format:2572", "GTEx"))).toBe(false);
  });

  it("offers ready files from any library", () => {
    expect(isCfdbFileSupported(file("format:3006", "GTEx"))).toBe(true);
  });
});

describe("fetchCfdbFilesByLocalIds", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("asks for extra fields alongside the listing's, and fails loudly", async () => {
    const queries: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((_url: string, init: RequestInit) => {
        queries.push(JSON.parse(init.body as string).query);
        return Promise.resolve(
          Response.json({ errors: [{ message: "no such field" }] }),
        );
      }),
    );

    await expect(
      fetchCfdbFilesByLocalIds(["a"], {
        extraFields: "collections { analyteClass }",
      }),
    ).rejects.toThrow("no such field");

    // One query, no fallback to a shape that would fail the same way.
    expect(queries).toHaveLength(1);
    expect(queries[0]).toContain("items {");
    expect(queries[0]).toContain("collections { analyteClass }");
    expect(queries[0]).toContain("assayType");
  });
});
