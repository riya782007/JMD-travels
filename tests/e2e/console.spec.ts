import { test, expect, type Page } from "@playwright/test";
async function start(page: Page, role = "owner") {
  await page.goto("/login");
  await page.getByLabel("Email").fill(role + "@example.test");
  await page
    .getByLabel("Password")
    .fill(process.env[role.toUpperCase() + "_PASSWORD"]!);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.locator("tbody tr").first()).toBeVisible();
}
test("owner console • select a customer, save a segment, prepare a campaign and record a booking", async ({
  page,
}) => {
  await start(page);
  const click = (label: string) =>
    page.getByRole("button", { name: label, exact: true }).click();
  await page.getByLabel("Select Aditya Nair").check();
  await page.getByText("Build audience").click();
  await expect(page.getByText("1 matching customer")).toBeVisible();
  await click("Save audience");
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Audience name").fill("Demo return trip");
  await dialog.getByRole("button", { name: "Save audience" }).click();
  await page.getByText("Prepare campaign", { exact: true }).last().click();
  await click("Destination");
  await page.getByLabel("Campaign name").fill("Demo campaign");
  await expect(page.locator(".mobilemsg")).toContainText("Hi Aditya Nair");
  await click("5 · Review & confirm");
  await page.getByRole("checkbox").check();
  await click("Confirm preparation");
  await expect(page.getByText(/Campaign saved/)).toBeVisible();
  await page.goto("/creative");
  await click("Generate copy");
  await click("Save creative");
  await expect(page.getByText("Attach to campaign")).toBeVisible();
  await page.goto("/pipeline?new=1");
  await dialog.locator('select[name="customer"]').selectOption({ index: 1 });
  await dialog.getByLabel("destination").fill("Andaman");
  await dialog.locator('[name="value"]').fill("18000");
  await dialog.locator('[name="depart"]').fill("2032-05-02");
  await dialog.locator('[name="return"]').fill("2032-05-06");
  await click("Create enquiry");
  const card = page.locator("article").filter({ hasText: "Andaman" }).first();
  await card.getByRole("button", { name: "Update stage" }).click();
  await dialog.locator('[name="stage"]').selectOption("Confirmed");
  await click("Save changes");
  await expect(
    page.locator(".lane").filter({ hasText: "Confirmed" }).getByText("Andaman"),
  ).toBeVisible();
  await page.goto("/bookings?destination=Andaman");
  await click("Record payment");
  await dialog.getByLabel("Received").fill("5000");
  await click("Record receipt");
  await expect(page.getByText(/Due ₹13,000/)).toBeVisible();
  await page.goto("/dashboard");
  await expect(page.locator(".stats")).toContainText("₹9,76,450");
  await expect(
    page.getByRole("link", { name: /23\s*Confirmed bookings/ }),
  ).toBeVisible();
});
test("owner console • sample render survives refresh and supports genuine reference upload and edit", async ({
  page,
}) => {
  await start(page);
  await page.goto("/video");
  const click = (label: string) =>
    page.getByRole("button", { name: label, exact: true }).click();
  await page.getByRole("combobox", { name: "Seconds" }).selectOption("4");
  await click("Render MP4");
  await expect(
    page.getByText("MP4 saved to your creative library."),
  ).toBeVisible({ timeout: 18000 });
  await page.reload();
  const download = page.waitForEvent("download");
  await page.getByText("Download MP4").first().click();
  const file = await (await download).path();
  await click("Reference video");
  const source = page.locator('input[accept="video/mp4,video/webm"]');
  await expect(source).toBeDisabled();
  await page.getByRole("checkbox").check();
  await source.setInputFiles("public/alpine-demo.webm");
  await expect(page.getByText(/Possible cuts|Continuous or soft/)).toBeVisible({
    timeout: 12000,
  });
  await click("Draft");
  await expect(page.getByRole("status")).toContainText("Draft");
  await click("Edit video");
  await page.getByRole("checkbox").check();
  await source.setInputFiles({
    name: "approved.mp4",
    mimeType: "video/mp4",
    buffer: (await import("node:fs")).readFileSync(file),
  });
  await expect(page.getByText(/Media loaded/)).toBeVisible({ timeout: 12000 });
  await page.getByLabel("Promotional overlay").fill("Custom offer");
  await click("Render MP4");
  await expect(page.getByText("Attach to campaign")).toBeVisible({
    timeout: 18000,
  });
  await page.getByText("Attach to campaign").click();
  await expect(page.locator(".mobilemsg video")).toBeVisible();
  await click("Festival");
  await page.getByLabel("Campaign name").fill("Video draft");
  await click("Save draft");
  await expect(page.getByText("Video draft")).toBeVisible();
  await page
    .locator(".line")
    .filter({ hasText: "Video draft" })
    .getByText("Reuse")
    .click();
  await expect(page.locator(".mobilemsg video")).toBeVisible();
});
test("owner console • staff restricted to P0", async ({ page }) => {
  await start(page, "staff");
  await page.goto("/video");
  await expect(page.getByText("Page not found")).toBeVisible();
});
