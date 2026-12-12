import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import Papa from "papaparse";
const shot = async (page: Page, name: string) => {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: "test-results/" + name + ".png" });
};
async function signIn(page: Page, role: string) {
  await page.goto("/contacts");
  await expect(page).toHaveURL(/login/);
  await page.getByLabel("Email").fill(role + "@example.test");
  await page
    .getByLabel("Password")
    .fill(process.env[role.toUpperCase() + "_PASSWORD"]!);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: /Contacts/ })).toBeVisible();
}
test("owner maps, previews, imports, saves a segment and downloads the exact eligible audience", async ({
  page,
}) => {
  const remote: string[] = [];
  page.on("request", (r) => {
    if (new URL(r.url()).hostname !== "127.0.0.1") remote.push(r.url());
  });
  await signIn(page, "owner");
  await expect(
    page.getByRole("button", { name: "Run number check" }),
  ).toBeDisabled();
  await page.getByText("Import CSV", { exact: true }).click();
  await page
    .getByLabel("Contact file")
    .setInputFiles("tests/fixtures/legacy_contacts_synthetic.csv");
  await page.getByText("Map columns", { exact: true }).click();
  await page.getByLabel("Advisor").selectOption("Notes");
  await page.getByText("Preview", { exact: true }).click();
  await expect(page.getByText(/Ambiguous/).first()).toBeVisible();
  await shot(page, "preview");
  await page.getByText("Commit import").click();
  await expect(page.getByText(/40 rows · 40 created/)).toBeVisible();
  const errors = page.waitForEvent("download");
  await page.getByText("Download error CSV").click();
  expect(readFileSync(await (await errors).path(), "utf8")).toContain(
    "03/04/05",
  );
  await page.getByText(/View contacts/).click();
  await shot(page, "contacts");
  await page.getByText("Test Aarav One", { exact: true }).click();
  await expect(page.getByText(/Synthetic agent 0/).first()).toBeVisible();
  await shot(page, "profile");
  await page.getByText("Duplicate review", { exact: true }).click();
  await expect(page.getByText("Mark shared number").first()).toBeVisible();
  await shot(page, "review");
  await page.getByRole("link", { name: "Contacts", exact: true }).click();
  await page.getByLabel("WhatsApp consent").selectOption("unknown");
  await page.getByText("Apply filters").click();
  await expect(page.locator("tbody tr")).toHaveCount(36);
  await page.getByText("Save as segment").click();
  await page.getByLabel("Segment name").fill("Awaiting permission");
  await page.getByText("Save segment", { exact: true }).click();
  await page.getByText(/Awaiting permission/).click();
  await expect(page.locator("tbody tr")).toHaveCount(36);
  await page.getByText("Reset", { exact: true }).click();
  await page.getByText("Export CSV", { exact: true }).click();
  await page.getByLabel("purpose").fill("Test review");
  const download = page.waitForEvent("download");
  await page.getByText("Download CSV", { exact: true }).click();
  const rows = Papa.parse<{ display_name: string; e164: string }>(
    readFileSync(await (await download).path(), "utf8"),
    { header: true },
  ).data;
  expect(rows.map((r) => [r.display_name, r.e164]).sort()).toEqual([
    ["Test Aarav One", "+919800000001"],
    ["Test Traveller 14", "+12025550114"],
    ["Test Traveller 9", "+12025550101"],
  ]);
  expect(remote).toEqual([]);
});
test("staff can browse but cannot export", async ({ page }) => {
  await signIn(page, "staff");
  await expect(page.getByRole("button", { name: "Export CSV" })).toBeDisabled();
  await expect(page.getByText("Owners only")).toBeVisible();
});
