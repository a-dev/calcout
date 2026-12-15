import { expect, test } from "@playwright/test";

test("reversing Updated keeps the open Sheet in view", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 480 });
  await page.goto("/calcout/");
  const newSheet = page.getByRole("button", { name: "New Sheet" });
  for (let i = 1; i <= 16; i++) {
    await newSheet.click();
    await page.locator(".cm-content").press("1");
  }

  const rows = page.getByRole("complementary", { name: "Library" }).getByRole("listitem");
  await expect(rows.first().getByLabel("Sheet title")).toBeInViewport();
  await expect(rows.last()).not.toBeInViewport();
  await page.getByLabel("Sort: Updated, newest first").click();
  await page.getByLabel("Updated, oldest first", { exact: true }).click();
  await expect(rows.last().getByLabel("Sheet title")).toBeInViewport();
});
