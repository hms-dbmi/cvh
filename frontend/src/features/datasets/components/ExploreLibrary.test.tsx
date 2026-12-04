import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type CfdbFile, fetchCfdbFilesByLocalIds } from "@/api/cfdb";
import { YacSignInRequired } from "@/features/profile/api/useYacAccess";
import type { DccType } from "../../../../cfdb-types";
import { EMPTY_TAG_EDITS } from "../libraryTags";
import type { SelectedFiles } from "./CfdbFileTable";
import ExploreLibrary, {
  ExploreFileTable,
  exploreSummary,
} from "./ExploreLibrary";

// Explore's YAC state, set per test. The profile's real banner code renders
// from these, so the tests check the words people see.
const yac = vi.hoisted(() => ({
  access: undefined as unknown,
  usage: undefined as unknown,
  usageError: null as Error | null,
  token: undefined as string | undefined,
  tokenError: null as Error | null,
}));
vi.mock("@/features/profile/api/useYacAccess", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@/features/profile/api/useYacAccess")
  >()),
  useGetYacAccess: () => ({ data: yac.access, isError: false }),
  useRequestYacAccess: () => ({ mutate: vi.fn(), isPending: false }),
  useYacUsage: () => ({ data: yac.usage, error: yac.usageError }),
  useYacToken: () => ({ data: yac.token, error: yac.tokenError }),
  useYacSignIn: () => vi.fn(),
}));
vi.mock("./ExploreChat", () => ({ default: () => <p>chat</p> }));

// The real cfdb lookup runs; only the network is faked, so a failure here is
// one the app can actually see.
const cfdbUp = (files: CfdbFile[]) =>
  Promise.resolve(Response.json({ data: { files: { items: files } } }));
const cfdbDown = () => Promise.reject(new TypeError("Failed to fetch"));

const dcc = { id: "dcc", dccName: "ENCODE", dccAbbreviation: "ENCODE" };
const bigwig = {
  localId: "f-bigwig",
  filename: "a.bigwig",
  fileFormat: { id: "format:3006", name: "BigWig" },
  assayType: { id: "assay", name: "Hi-C" },
  dcc,
} as unknown as CfdbFile;
// FASTQ has no Gosling file type, so it's listed but can't be selected.
const fastq = {
  localId: "f-fastq",
  filename: "b.fastq",
  fileFormat: { id: "format:1930", name: "FASTQ" },
  dcc,
} as unknown as CfdbFile;

const ids = (n: number) => Array.from({ length: n }, (_, i) => `f${i}`);

describe("exploreSummary", () => {
  it("says nothing until a filter reaches the files", () => {
    expect(exploreSummary(null)).toEqual({
      label: null,
      warning: null,
      canContinue: false,
    });
  });

  it("lets you continue with 1 to 100 files", () => {
    expect(exploreSummary(ids(0)).canContinue).toBe(false);
    expect(exploreSummary(ids(1))).toEqual({
      label: "1 File Matched",
      warning: null,
      canContinue: true,
    });
    expect(exploreSummary(ids(100)).canContinue).toBe(true);
  });

  it("asks for more filters above 100 files", () => {
    expect(exploreSummary(ids(101))).toEqual({
      label: "101 Files Matched",
      warning:
        "Too many files to review. Filter to 100 or fewer to select files to add to a workspace.",
      canContinue: false,
    });
  });
});

// The last selection the table made, to check what it kept.
let lastSelected: SelectedFiles = new Map();
function Table({
  fileIds,
  initial = new Map(),
}: {
  fileIds: string[];
  initial?: SelectedFiles;
}) {
  const [selected, setSelected] = useState<SelectedFiles>(initial);
  const [edits, setEdits] = useState(EMPTY_TAG_EDITS);
  lastSelected = selected;
  return (
    <ExploreFileTable
      dccId="dcc"
      fileIds={fileIds}
      selected={selected}
      setSelected={setSelected}
      tagging={{
        edits,
        onChange: setEdits,
        workspaceTags: [],
        onFilesChange: vi.fn(),
      }}
    />
  );
}

function renderTable(
  fileIds = ["f-bigwig", "f-fastq"],
  initial?: SelectedFiles,
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <Table fileIds={fileIds} initial={initial} />
    </QueryClientProvider>,
  );
}

const rowFor = async (filename: string) => {
  const row = (await screen.findByText(filename)).closest("tr");
  if (!row) throw new Error(`no row for ${filename}`);
  return within(row).getByRole("checkbox");
};

describe("ExploreFileTable", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("selects only the files CVH can visualize", async () => {
    fetchMock.mockImplementation(() => cfdbUp([bigwig, fastq]));
    renderTable();

    const bigwigBox = await rowFor("a.bigwig");
    expect(await rowFor("b.fastq")).toBeDisabled();
    fireEvent.click(bigwigBox);
    expect(bigwigBox).toBeChecked();
  });

  it("sorts by a column ascending, then descending, from its heading", async () => {
    fetchMock.mockImplementation(() => cfdbUp([fastq, bigwig]));
    renderTable();
    await rowFor("a.bigwig");
    const names = () =>
      screen.getAllByText(/\.(bigwig|fastq)$/).map((el) => el.textContent);
    expect(names()).toEqual(["b.fastq", "a.bigwig"]);

    const heading = screen.getByRole("button", { name: "Dataset Name" });
    fireEvent.click(heading);
    expect(names()).toEqual(["a.bigwig", "b.fastq"]);
    fireEvent.click(heading);
    expect(names()).toEqual(["b.fastq", "a.bigwig"]);
    expect(
      screen.getByRole("columnheader", { name: "Dataset Name" }),
    ).toHaveAttribute("aria-sort", "descending");
  });

  it("shows the selection's tags, as chips while they're applied", async () => {
    fetchMock.mockImplementation(() => cfdbUp([bigwig, fastq]));
    renderTable();

    const isChip = (el: HTMLElement) => !!el.closest(".MuiChip-root");
    expect(isChip(await screen.findByText("Hi-C"))).toBe(false);
    expect(
      screen.queryByRole("checkbox", { name: "Apply assay" }),
    ).not.toBeInTheDocument();

    fireEvent.click(await rowFor("a.bigwig"));
    expect(
      screen.getByRole("checkbox", { name: "Apply assay" }),
    ).toBeInTheDocument();
    expect(isChip(screen.getByText("Hi-C"))).toBe(true);

    fireEvent.click(screen.getByRole("checkbox", { name: "Apply assay" }));
    expect(isChip(screen.getByText("Hi-C"))).toBe(false);
  });

  it("selects all only the files CVH can visualize", async () => {
    fetchMock.mockImplementation(() => cfdbUp([bigwig, fastq]));
    renderTable();

    const bigwigBox = await rowFor("a.bigwig");
    fireEvent.click(screen.getAllByRole("checkbox")[0]);
    expect(bigwigBox).toBeChecked();
    expect(await rowFor("b.fastq")).not.toBeChecked();
  });

  it("says why a file can't be selected, and what each checkbox does", async () => {
    // BAM is processed only for some libraries, e.g. not HuBMAP.
    const bam = {
      localId: "f-bam",
      filename: "c.bam",
      fileFormat: { id: "format:2572", name: "BAM" },
      dcc: { ...dcc, dccName: "HuBMAP", dccAbbreviation: "HuBMAP" },
    } as unknown as CfdbFile;
    fetchMock.mockImplementation(() => cfdbUp([bigwig, fastq, bam]));
    renderTable(["f-bigwig", "f-fastq", "f-bam"]);

    const fastqBox = await rowFor("b.fastq");
    expect(fastqBox).toBeDisabled();
    expect(fastqBox).toHaveAccessibleName(
      "b.fastq: Visualization isn't available for FASTQ files.",
    );
    expect(await rowFor("c.bam")).toHaveAccessibleName(
      "c.bam: BAM files from HuBMAP can't be visualized yet.",
    );

    const bigwigBox = await rowFor("a.bigwig");
    await userEvent.hover(bigwigBox);
    expect(await screen.findByRole("tooltip")).toHaveTextContent(
      "Select file.",
    );

    const all = screen.getByRole("checkbox", {
      name: "Select the files shown",
    });
    await userEvent.unhover(bigwigBox);
    await userEvent.hover(all);
    expect(await screen.findByRole("tooltip")).toHaveTextContent(
      "Files that can't be visualized are skipped.",
    );
  });

  it("asks cfdb for at most 500 IDs per request", async () => {
    fetchMock.mockImplementation(async (_url: string, init: RequestInit) => {
      const { variables } = JSON.parse(String(init.body));
      const requested: string[] = variables.input[0].localId;
      return Response.json({
        data: {
          files: { items: requested.map((id) => ({ ...bigwig, localId: id })) },
        },
      });
    });

    const files = await fetchCfdbFilesByLocalIds(ids(501));
    expect(files).toHaveLength(501);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("offers a retry when cfdb can't be reached", async () => {
    let up = false;
    fetchMock.mockImplementation(() => (up ? cfdbUp([bigwig]) : cfdbDown()));
    renderTable(["f-bigwig"]);

    const retry = await screen.findByRole("button", { name: "Try Again" });
    up = true;
    fireEvent.click(retry);
    expect(await rowFor("a.bigwig")).toBeEnabled();
  });

  it("treats a cfdb error with partial data as a failure", async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve(
        Response.json({
          data: { files: null },
          errors: [{ message: "validation failed" }],
        }),
      ),
    );
    renderTable(["f-bigwig"]);

    expect(
      await screen.findByRole("button", { name: "Try Again" }),
    ).toBeInTheDocument();
  });

  it("ignores files nobody asked for", async () => {
    // Another library's file sharing an ID mustn't fill the missing slot.
    const stranger = { ...fastq, localId: "f-other" } as CfdbFile;
    fetchMock.mockImplementation(() => cfdbUp([bigwig, stranger]));
    renderTable(["f-bigwig", "f-gone"]);

    expect(
      await screen.findByText(
        "1 file matched in Explore isn’t in the library right now.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText("b.fastq")).not.toBeInTheDocument();
  });

  it("lists this library's file, not another's with the same ID", async () => {
    const otherLibrary = {
      ...bigwig,
      filename: "other.bigwig",
      dcc: { id: "other", dccName: "Other", dccAbbreviation: "OTHER" },
    } as CfdbFile;
    // cfdb returns the other library's file last.
    fetchMock.mockImplementation(() => cfdbUp([bigwig, otherLibrary]));
    renderTable(["f-bigwig"]);

    expect(await screen.findByText("a.bigwig")).toBeInTheDocument();
    expect(screen.queryByText("other.bigwig")).not.toBeInTheDocument();
  });

  it("keeps selected files' records when selecting all", async () => {
    const bigwig2 = { ...bigwig, localId: "f-bigwig-2", filename: "c.bigwig" };
    // Already selected; its record may hold fields fetched for tags.
    const kept = { ...bigwig };
    fetchMock.mockImplementation(() => cfdbUp([bigwig, bigwig2, fastq]));
    renderTable(
      ["f-bigwig", "f-bigwig-2", "f-fastq"],
      new Map([["f-bigwig", kept]]),
    );
    await rowFor("c.bigwig");

    // The header checkbox, not the tag strip's above the table.
    fireEvent.click(
      within(screen.getByRole("table")).getAllByRole("checkbox")[0],
    );

    expect([...lastSelected.keys()].sort()).toEqual(["f-bigwig", "f-bigwig-2"]);
    expect(lastSelected.get("f-bigwig")).toBe(kept);
  });

  it("says when matched files aren't in cfdb", async () => {
    fetchMock.mockImplementation(() => cfdbUp([bigwig]));
    renderTable(["f-bigwig", "f-gone"]);

    expect(
      await screen.findByText(
        "1 file matched in Explore isn’t in the library right now.",
      ),
    ).toBeInTheDocument();
  });
});

describe("ExploreLibrary", () => {
  const library = { dccName: "ENCODE", dccAbbreviation: "ENCODE" } as DccType;
  const usage = (percent: number) => ({
    spent_usd: 0,
    limit_usd: 2,
    percent_used: percent,
    renews_on: "2026-12-01",
  });

  beforeEach(() => {
    Object.assign(yac, {
      access: { status: "approved" },
      usage: usage(10),
      usageError: null,
      token: "yac-token",
      tokenError: null,
    });
  });

  const renderExplore = () =>
    render(
      <ExploreLibrary
        dcc={library}
        selectingIds={null}
        onFileIdsChange={vi.fn()}
        onConversationChange={vi.fn()}
        selected={new Map()}
        setSelected={vi.fn()}
        tagging={{
          edits: EMPTY_TAG_EDITS,
          onChange: vi.fn(),
          workspaceTags: [],
          onFilesChange: vi.fn(),
        }}
      />,
    );

  it("shows the chat to approved users with a token", async () => {
    renderExplore();
    expect(await screen.findByText("chat")).toBeInTheDocument();
  });

  it("keeps the chat with a warning near the monthly limit", async () => {
    yac.usage = usage(90);
    renderExplore();
    expect(await screen.findByText("chat")).toBeInTheDocument();
    expect(screen.getByText("AI Credit Near Limit")).toBeInTheDocument();
  });

  it("asks for a sign-in instead of the chat when there's no token", () => {
    yac.token = undefined;
    yac.tokenError = new YacSignInRequired("login_required");
    renderExplore();
    expect(
      screen.getByText("Sign in to the AI service to use Explore."),
    ).toBeInTheDocument();
    expect(screen.queryByText("chat")).not.toBeInTheDocument();
  });

  it("stays quiet when one refresh fails but a token is in hand", async () => {
    yac.tokenError = new Error("network");
    renderExplore();
    expect(await screen.findByText("chat")).toBeInTheDocument();
    expect(
      screen.queryByText(/Explore is unavailable/),
    ).not.toBeInTheDocument();
  });

  it("shows the request's status, not the chat, before approval", () => {
    yac.access = { status: "pending", requested_at: "2026-11-18T12:00:00Z" };
    renderExplore();
    expect(
      screen.getByText("Access request sent on Nov 18, 2026"),
    ).toBeInTheDocument();
    expect(screen.queryByText("chat")).not.toBeInTheDocument();
  });
});
