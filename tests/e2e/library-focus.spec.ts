import { expect, test } from "@playwright/test";

test("renaming keeps rows in place until focus leaves the Library list", async ({ page }) => {
  await page.goto("/calcout/");
  const newSheet = page.getByRole("button", { name: "New Sheet" });
  const title = page.getByLabel("Sheet title");
  await newSheet.click();
  await page.locator(".cm-content").fill("First");
  await newSheet.click();
  await title.fill("Second");
  await page.getByRole("button", { name: "First", exact: true }).click();

  const rows = page.getByRole("listitem");
  await title.fill("Renamed");
  await expect(rows.nth(1).getByLabel("Sheet title")).toBeFocused();
  await title.press("Tab");
  await expect(rows.nth(1).getByRole("button", { name: "Duplicate" })).toBeFocused();

  await newSheet.focus();
  await expect(rows.first().getByLabel("Sheet title")).toHaveValue("Renamed");
});
