import { expect, test } from "@playwright/test";

test("authenticated user lands in the project view showing their workspace", async ({
  page,
}) => {
  // /project route with no slug auto-navigates to the user's first
  // workspace; the workspace switcher in the header displays its name.
  await page.goto("/project");
  await expect(page.getByText("E2E Test Project")).toBeVisible();
});

test("a workspace the user can't open shows Access Denied", async ({
  page,
}) => {
  await page.addInitScript(() => {
    // biome-ignore lint/suspicious/noExplicitAny: e2e harness only
    (window as any).__e2eNoAccessWorkspace = true;
  });
  await page.goto("/project/00000000-0000-0000-0000-000000000099");
  await expect(
    page.getByRole("heading", { name: "Access Denied" }),
  ).toBeVisible();
  await expect(
    page.getByText("Your account does not have permission to view this page."),
  ).toBeVisible();
});
