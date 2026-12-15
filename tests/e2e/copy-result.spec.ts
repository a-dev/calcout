import { expect, test } from "@playwright/test";

test.use({ permissions: ["clipboard-read", "clipboard-write"] });

const CARET_ON_RESULT_LINE = "1 / 3";

async function openSheetWithARepeatingResult(page: import("@playwright/test").Page) {
  await page.goto("/calcout/");
  await page.getByRole("button", { name: "New Sheet" }).click();
  await page.locator(".cm-content").click();
  await page.keyboard.type(CARET_ON_RESULT_LINE);
  await expect(page.locator(".cm-calcout-result")).toHaveCount(1);
}

function readClipboard(page: import("@playwright/test").Page): Promise<string> {
  return page.evaluate(() => navigator.clipboard.readText());
}

test("clicking a Result copies full precision and confirms", async ({ page }) => {
  await openSheetWithARepeatingResult(page);

  const result = page.locator(".cm-calcout-result");
  const displayed = (await result.textContent()) ?? "";
  await result.click();

  const clipboard = await readClipboard(page);
  expect(clipboard.startsWith("0.3333333333")).toBe(true);
  expect(clipboard.length).toBeGreaterThan(displayed.length);
  await expect(page.getByText(`${displayed} copied`).first()).toBeVisible();

  await expect(page.locator(".cm-content")).toHaveText(CARET_ON_RESULT_LINE + displayed);
});

test("Cmd/Ctrl-C with nothing selected copies the Result and confirms too", async ({ page }) => {
  await openSheetWithARepeatingResult(page);

  await page.locator(".cm-content").click();
  await page.keyboard.press("Control+End");
  await page.keyboard.press("ControlOrMeta+c");

  const clipboard = await readClipboard(page);
  expect(clipboard.startsWith("0.3333333333")).toBe(true);
  expect(clipboard).not.toBe(CARET_ON_RESULT_LINE);
  await expect(page.getByText("copied").first()).toBeVisible();
});
