import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Page } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import Papa from "papaparse";
const shot = async (page: Page, name: string) => {
  await expect(page.getByText("Loading workspace…")).toHaveCount(0);
  await expect(page.locator("main h1:visible")).toHaveCount(1);
  await page.evaluate(() => document.fonts.ready);
  const check = await new AxeBuilder({ page }).analyze();
  expect
    .soft(
      check.violations.map((v) => [
        v.id,
        v.nodes.slice(0, 2).map((n) => n.target),
      ]),
      name,
    )
    .toEqual([]);
  const session = await page.context().newCDPSession(page);
  const { data } = await session.send("Page.captureScreenshot", {
    format: "webp",
    quality: 94,
  });
  writeFileSync("test-results/" + name + ".webp", Buffer.from(data, "base64"));
  await session.detach();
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
  await page.getByText("Import CSV or XLSX", { exact: true }).click();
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
  await expect(page.locator("tbody tr")).toHaveCount(40);
  await expect(
    page.getByRole("heading", { name: /Contacts\s*40/ }),
  ).toBeVisible();
  await shot(page, "contacts");
  await page.getByRole("link", { name: "Dashboard" }).click();
  await expect(
    page.getByRole("link", { name: /40\s*Total customers/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: /7\s*Duplicate pairs/ }),
  ).toBeVisible();
  await shot(page, "dashboard");
  const shortcut = page.locator('a[href*="?pair="]').last();
  const pairId = (await shortcut.getAttribute("href"))!.split("?pair=")[1];
  await shortcut.click();
  const selected = page.locator("main section").first();
  await expect(selected).toHaveAttribute("id", "pair-" + pairId);
  await expect(selected).toBeInViewport();
  await page.getByRole("link", { name: "Dashboard" }).click();
  await page.getByRole("link", { name: /Missing phone/ }).click();
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await page.getByLabel("Search contacts").fill("NoSuchTraveller");
  await page.getByText("Apply filters").click();
  await expect(
    page.getByRole("heading", { name: "No matching contacts" }),
  ).toBeVisible();
  await page.getByRole("link", { name: /Clear filters/ }).click();
  await expect(page.locator("tbody tr")).toHaveCount(40);
  await expect(page.getByLabel("Search contacts")).toHaveValue("");
  await page.getByText("Test Aarav One", { exact: true }).click();
  await expect(page.getByText(/Synthetic agent 0/).first()).toBeVisible();
  await shot(page, "profile");
  await page.getByRole("link", { name: "Contacts", exact: true }).click();
  await page.getByText("Test Traveller 9", { exact: true }).click();
  await page.getByLabel("Review evidence").fill("Synthetic signed note");
  await page.getByText("Confirm evidence", { exact: true }).click();
  await expect(
    page.getByText("Eligible", { exact: false }).first(),
  ).toBeVisible();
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
    ["Test Traveller 9", "+919876500109"],
  ]);
  await page.goto("/import");
  await page
    .getByLabel("Contact file")
    .setInputFiles("tests/fixtures/legacy_contacts_synthetic.csv");
  await page.getByText("Map columns", { exact: true }).click();
  await expect(page.getByText(/already been imported/)).toBeVisible();
  await page.getByText("Preview", { exact: true }).click();
  await expect(page.getByLabel("Confirm repeat import")).toHaveAttribute(
    "required",
    "",
  );
  expect(remote).toEqual([]);
});
test("staff can browse but cannot export", async ({ page }) => {
  await signIn(page, "staff");
  await expect(page.getByRole("button", { name: "Export CSV" })).toBeDisabled();
  await expect(page.getByText("Owners only")).toBeVisible();
});
test("simulated provider marks manual contact without implying identity", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, "owner");
  await page.getByText(/Add contact/).click();
  await page.getByLabel("Name", { exact: true }).fill("Test Mobile");
  await page.getByLabel("Phone", { exact: true }).fill("+91 98765 00186");
  await page.getByText("Create contact").click();
  await expect(
    page.getByRole("heading", { name: "Test Mobile" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Contacts", exact: true }).click();
  await page.getByLabel("Check +919876500186").check();
  await page.getByText("Run number check").click();
  await expect(page.getByText("SIMULATED", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("table").getByText("inactive", { exact: true }),
  ).toBeVisible();
  await shot(page, "mobile");
  for (const name of ["WhatsApp consent", "Lifecycle"]) {
    const box = await page.getByLabel(name).boundingBox();
    expect(box?.width).toBeGreaterThan(100);
  }
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
});
test("findings 7, 8, 10 · nonce, same-origin session, XLSX picker and damaged values", async ({
  page,
}) => {
  const response = await page.goto("/login");
  await shot(page, "login");
  await page.getByRole("button", { name: "Show characters" }).click();
  await expect(page.getByLabel("Password")).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Hide characters" }).click();
  await expect(page.getByLabel("Password")).toHaveAttribute("type", "password");
  const script = response!
    .headers()
    ["content-security-policy"].split(";")
    .find((v) => v.includes("script-src"))!;
  expect(script).toContain("'nonce-");
  expect(script).not.toContain("'unsafe-inline'");
  await signIn(page, "owner");
  const cookie = (await page.context().cookies()).find((c) => c.name === "jmd");
  expect(cookie).toMatchObject({
    httpOnly: true,
    sameSite: "Strict",
    path: "/",
  });
  expect(cookie!.expires).toBeGreaterThan(Date.now() / 1000 + 3600);
  await page.goto("/import");
  await page
    .getByLabel("Contact file")
    .setInputFiles("tests/fixtures/legacy_contacts_synthetic.xlsx");
  await page.getByText("Map columns", { exact: true }).click();
  await page.getByLabel("Worksheet").selectOption({ label: "Formats" });
  await page.getByText("Preview", { exact: true }).click();
  await expect(page.getByText(/Damaged scientific notation/)).toBeVisible();
  await expect(
    page.getByRole("table").getByText("+919876500003"),
  ).toBeVisible();
});
