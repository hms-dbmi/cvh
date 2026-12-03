import { expect, type Page, test } from "@playwright/test";
import { gotoWorkspace, readRequests } from "./_helpers";

const PROJECT_ID = "00000000-0000-0000-0000-000000000010";
const CFDB_API_URL = "http://127.0.0.1:9100";
const BIGWIG_LOCAL_ID = "e2e-bigwig-1";
// Per CFDB_DCC_URL_SLUG in src/api/cfdb.ts: GraphQL `4DN_DCIC` → `/data/4dn`.
const EXPECTED_SOURCE_URL = `${CFDB_API_URL}/data/4dn/${BIGWIG_LOCAL_ID}`;

test("adding a bigwig from the data library posts it to /api/datasets/bulk with the CFDB source url", async ({
  page,
}) => {
  await gotoWorkspace(page, PROJECT_ID);

  const browse = page.getByRole("button", { name: "Browse Library" });
  await browse.click();

  // Pick the only mocked DCC.
  const dialog = page.getByRole("dialog");
  await dialog.getByText("4D NUCLEOME DATA COORDINATION").click();

  // The mocked file list has one bigwig and one BAM — both are
  // supported (bigwig as a ready type, BAM as a cfdb-processable type)
  // so both checkboxes should be enabled. Toggle the bigwig row.
  const bigwigRow = dialog
    .getByRole("row")
    .filter({ hasText: "e2e-track.bigwig" });
  await expect(bigwigRow.getByRole("checkbox")).toBeEnabled();
  await bigwigRow.getByRole("checkbox").check();

  // Files go to the workspace the library was opened from.
  await dialog.getByRole("button", { name: "Add to E2E Test Project" }).click();

  // One bulk request for the whole selection, tagged from the file's cfdb
  // record (it has no assay target, so no target tag).
  await expect
    .poll(() => readRequests(page))
    .toContainEqual({
      method: "POST",
      path: "/api/datasets/bulk",
      body: {
        workspace_uuid: PROJECT_ID,
        tool: "gosling",
        datasets: [
          {
            name: "e2e-track.bigwig",
            source_url: EXPECTED_SOURCE_URL,
            data_type: "bigwig",
            assembly: "hg38",
            tags: [
              { key: "assay", tag: "Hi-C" },
              { key: "biosample", tag: "liver" },
              { key: "output", tag: "contact matrix" },
            ],
            file_type: "bigwig",
          },
        ],
      },
    });
});

// Opens the 4DN library and ticks the bigwig, so the tag strip shows.
async function selectBigwig(page: Page) {
  await gotoWorkspace(page, PROJECT_ID);
  await page.getByRole("button", { name: "Browse Library" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByText("4D NUCLEOME DATA COORDINATION").click();
  const row = dialog.getByRole("row").filter({ hasText: "e2e-track.bigwig" });
  // The row's distance below the strip's title, which survives scrolling.
  const gap = async (title: string) => {
    const [r, t] = await Promise.all([
      row.boundingBox(),
      dialog.getByText(title, { exact: true }).boundingBox(),
    ]);
    return (r?.y ?? 0) - (t?.y ?? 0);
  };
  const before = await gap("Tags");
  await row.getByRole("checkbox").check();
  // The strip fills in place, so the table doesn't jump.
  expect(await gap("Tags")).toBe(before);
  return dialog;
}

// The tags the bulk add sent for its one file, once it's been sent.
async function sentTags(page: Page) {
  const add = (await readRequests(page)).find(
    (r) => r.method === "POST" && r.path === "/api/datasets/bulk",
  );
  const body = add?.body as { datasets: { tags: unknown[] }[] } | undefined;
  return body?.datasets[0].tags;
}

test("a tag unticked in the tag strip isn't added", async ({ page }) => {
  const dialog = await selectBigwig(page);

  await dialog.getByRole("checkbox", { name: "Apply assay" }).uncheck();
  await dialog.getByRole("button", { name: "Add to E2E Test Project" }).click();

  await expect
    .poll(() => sentTags(page))
    .toEqual([
      { key: "biosample", tag: "liver" },
      { key: "output", tag: "contact matrix" },
    ]);
});

test("a tag added in the tag strip goes on every selected file", async ({
  page,
}) => {
  const dialog = await selectBigwig(page);

  await dialog.getByRole("button", { name: "Add Tag" }).click();
  await page.getByRole("menuitem", { name: "Your own tag…" }).click();
  // The library dialog is aria-hidden while the editor is open.
  const editor = page.getByRole("dialog", { name: "Add Tag" });
  await editor.getByLabel("Title").fill("set");
  await editor.getByLabel("Value").fill("my cohort");
  await editor.getByRole("button", { name: "Add Tag" }).click();
  await expect(editor).toBeHidden();

  await expect(
    dialog.getByRole("checkbox", { name: "Apply set" }),
  ).toBeChecked();
  await dialog.getByRole("button", { name: "Add to E2E Test Project" }).click();

  await expect
    .poll(() => sentTags(page))
    .toContainEqual({ key: "set", tag: "my cohort" });
});

test("a field picked from the library is fetched and added as a tag", async ({
  page,
}) => {
  const dialog = await selectBigwig(page);

  await dialog.getByRole("button", { name: "Add Tag" }).click();
  // The library dialog is aria-hidden while the menu is open.
  const menu = page.getByRole("menu");
  // 4DN doesn't fill in analyte class, so it isn't offered.
  await expect(
    menu.getByRole("menuitem", { name: "analyte class" }),
  ).toHaveCount(0);
  await menu.getByRole("menuitem", { name: "species" }).click();
  await expect(
    dialog.getByRole("button", { name: /^species · 1 value/ }),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Add to E2E Test Project" }).click();

  await expect
    .poll(() => sentTags(page))
    .toContainEqual({ key: "species", tag: "Homo sapiens" });
});

test("adding waits for a picked field, and stops if it can't load", async ({
  page,
}) => {
  const dialog = await selectBigwig(page);
  await dialog.getByRole("button", { name: "Add Tag" }).click();
  await page
    .getByRole("menu")
    .getByRole("menuitem", { name: "species" })
    .click();
  await expect(
    dialog.getByRole("button", { name: /^species · 1 value/ }),
  ).toBeVisible();

  // cfdb goes away, then another file is ticked: its species can't load.
  await page.evaluate(() => {
    (globalThis as { __e2eCfdbDown?: boolean }).__e2eCfdbDown = true;
  });
  await dialog
    .getByRole("row")
    .filter({ hasText: "e2e-alignments.bam" })
    .getByRole("checkbox")
    .check();
  await expect(
    page.getByText(/Couldn’t load species for every selected file/),
  ).toBeVisible();

  await dialog.getByRole("button", { name: "Add to E2E Test Project" }).click();

  // The add tries again, can't, and adds nothing rather than lose the tag.
  await expect(
    page.getByText("Couldn’t load the selected files’ tags. Try again."),
  ).toBeVisible();
  expect(
    (await readRequests(page)).some((r) => r.path === "/api/datasets/bulk"),
  ).toBe(false);
});

test("Explore asks for AI access before showing the chat", async ({ page }) => {
  await gotoWorkspace(page, PROJECT_ID);
  await page.getByRole("button", { name: "Browse Library" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByText("4D NUCLEOME DATA COORDINATION").click();

  await dialog.getByRole("tab", { name: /Explore/ }).click();

  // The mocked user hasn't asked for access yet: the profile's banner, as a
  // warning here since it blocks the tab, and nothing to select until the
  // chat's filters narrow the files.
  await expect(
    dialog.locator(".MuiAlert-outlinedWarning", {
      hasText: "AI features aren’t enabled for your account.",
    }),
  ).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Request Access" }),
  ).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Continue to Select Files" }),
  ).toBeDisabled();

  // Escape belongs to the chat's inputs here; it mustn't close the dialog.
  // (Closing resets to Browse at once, before the dialog fades out.)
  await page.keyboard.press("Escape");
  await expect(dialog.getByRole("tab", { name: /Explore/ })).toHaveAttribute(
    "aria-selected",
    "true",
  );

  // Back on Browse, the file table is still there.
  await dialog.getByRole("tab", { name: "Browse" }).click();
  await expect(
    dialog.getByRole("row").filter({ hasText: "e2e-track.bigwig" }),
  ).toBeVisible();

  // No message was sent, so there's no conversation to lose: leaving the
  // library doesn't ask first.
  await dialog.getByRole("button", { name: "Back to Data Catalogs" }).click();
  await expect(
    page.getByRole("dialog", { name: "Leave this library?" }),
  ).toBeHidden();
  await expect(dialog.getByRole("tab", { name: /Explore/ })).toBeHidden();
});

test("a long Explore conversation scrolls inside the chat, not the page", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.assign(window, { __e2eYacStatus: "approved" }),
  );
  await gotoWorkspace(page, PROJECT_ID);
  await page.getByRole("button", { name: "Browse Library" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByText("4D NUCLEOME DATA COORDINATION").click();
  await dialog.getByRole("tab", { name: /Explore/ }).click();
  const chat = page.locator(".udi-yac");
  await expect(chat).toBeVisible();
  const content = page.locator(".MuiDialogContent-root");
  const overflow = () =>
    content.evaluate((el) => el.scrollHeight - el.clientHeight);
  const chatHeight = () => chat.evaluate((el) => el.clientHeight);
  const before = { overflow: await overflow(), chat: await chatHeight() };

  // Stand-in for a long session: tall content in udi-yac's outer layout,
  // which (unlike its chat column) doesn't clip, as with a tall data panel
  // or chart grid.
  await chat.evaluate((root) => {
    const tall = document.createElement("div");
    tall.style.height = "3000px";
    root.firstElementChild?.appendChild(tall);
  });

  // The chat keeps its height and scrolls inside; the dialog doesn't grow.
  expect(await chatHeight()).toBe(before.chat);
  expect(await overflow()).toBe(before.overflow);
});

test("after a chat message, leaving the library asks first", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.assign(window, { __e2eYacStatus: "approved" }),
  );
  await gotoWorkspace(page, PROJECT_ID);
  await page.getByRole("button", { name: "Browse Library" }).click();
  const dialog = page.getByRole("dialog").first();
  const library = page.getByText("4D NUCLEOME DATA COORDINATION");
  await library.click();
  await dialog.getByRole("tab", { name: /Explore/ }).click();

  // udi-yac reports message_sent as the message goes out, before any reply.
  const question = page.getByPlaceholder("Ask a question...");
  await question.fill("How many files are there?");
  await question.press("Enter");

  const back = dialog.getByRole("button", { name: "Back to Data Catalogs" });
  const confirm = page.getByRole("dialog", { name: "Leave this library?" });
  await back.click();
  await confirm.getByRole("button", { name: "Stay" }).click();
  await expect(confirm).toBeHidden();
  await expect(dialog.getByRole("tab", { name: /Explore/ })).toHaveAttribute(
    "aria-selected",
    "true",
  );

  await back.click();
  await confirm.getByRole("button", { name: "Leave" }).click();
  // The library's header repeats its name, so check its tabs are gone, once
  // the confirm has closed and the library dialog is no longer aria-hidden.
  await expect(confirm).toBeHidden();
  const explore = dialog.getByRole("tab", { name: /Explore/ });
  await expect(explore).toBeHidden();

  // Leaving reset the conversation, so the next visit leaves right away.
  await library.click();
  await back.click();
  await expect(confirm).toBeHidden();
  await expect(explore).toBeHidden();
});

test("a library's description is in a tooltip by its title", async ({
  page,
}) => {
  await gotoWorkspace(page, PROJECT_ID);
  await page.getByRole("button", { name: "Browse Library" }).click();
  const dialog = page.getByRole("dialog");
  // The catalog card: named by the library, described by its description.
  const card = dialog.getByRole("button", {
    name: "4D NUCLEOME DATA COORDINATION AND INTEGRATION CENTER",
  });
  await expect(card).toHaveAccessibleDescription("E2E 4DN fixture");
  await card.click();

  const about = dialog.getByRole("button", { name: /^About 4D NUCLEOME/ });
  await about.hover();
  await expect(page.getByRole("tooltip")).toHaveText("E2E 4DN fixture");
});
