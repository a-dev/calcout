import { expect, test } from "@playwright/test";

test("active and total Lines span the Sheet editor", async ({ page }) => {
  await page.goto("/calcout/");
  await page.getByRole("button", { name: "New Sheet" }).click();
  await page.locator(".cm-content").click();
  await page.keyboard.insertText("120\ntotal\nNotes");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  const total = page.locator(".cm-line").filter({ hasText: "total" });
  await expect(total.locator(".cm-calcout-result")).toBeVisible();
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 800 });
    const editor = await page.locator(".cm-scroller").boundingBox();
    for (const line of [page.locator(".cm-activeLine"), total]) {
      await expect(line).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      const inset = await line.evaluate((row) => {
        const style = getComputedStyle(row);
        const divider = getComputedStyle(row, "::after");
        return {
          left: divider.left,
          right: divider.right,
          paddingLeft: style.paddingLeft,
          paddingRight: style.paddingRight,
        };
      });
      expect(parseFloat(inset.left)).toBeGreaterThan(0);
      expect(inset.left).toBe(inset.paddingLeft);
      expect(inset.right).toBe(inset.paddingRight);
      expect(await line.boundingBox()).toMatchObject({ x: editor!.x, width: editor!.width });
    }
  }
});

test("only the outer edges of a Sheet get extra padding", async ({ page }) => {
  await page.goto("/calcout/");
  await page.getByRole("button", { name: "New Sheet" }).click();
  await page.locator(".cm-content").click();
  const lines = page.locator(".cm-line");
  await expect(lines).toHaveCSS("padding-top", "16px");
  await expect(lines).toHaveCSS("padding-bottom", "16px");
  const dividers = () =>
    lines.evaluateAll((rows) =>
      rows.map((row) => getComputedStyle(row, "::after").content !== "none"),
    );
  expect(await dividers()).toEqual([false]);
  await page.keyboard.insertText("First\nMiddle\nLast");
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await dividers()).toEqual([true, true, false]);
    await expect(lines.first()).toHaveCSS("padding-top", "16px");
    await expect(lines.first()).toHaveCSS("padding-bottom", "7px");
    await expect(lines.nth(1)).toHaveCSS("padding-top", "6px");
    await expect(lines.nth(1)).toHaveCSS("padding-bottom", "7px");
    await expect(lines.last()).toHaveCSS("padding-top", "6px");
    await expect(lines.last()).toHaveCSS("padding-bottom", "16px");
  }
});

test("short Results stay beside their Lines on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/calcout/");
  await page.locator(".cm-content").click();
  await page.keyboard.insertText("123+10");
  const result = page.locator(".cm-calcout-result");
  await expect(result).toHaveText("133");
  expect(
    await result.evaluate((node) => {
      const range = document.createRange();
      range.selectNodeContents(node.closest(".cm-line")!.firstChild!);
      return node.getBoundingClientRect().top < range.getBoundingClientRect().bottom;
    }),
  ).toBe(true);
  await page.keyboard.press("Enter");
  await page.keyboard.insertText("123456789012345 + 123456789012345");
  const longResult = page.locator(".cm-calcout-result").last();
  await expect(longResult).toHaveText("246913578024690");
  await expect(longResult).toBeInViewport({ ratio: 1 });
});

test("returning to the Library leaves search closed and the delete dialog in view", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/calcout/");
  await page.getByRole("button", { name: "Back to Library" }).click();
  await expect(page.getByRole("button", { name: "Clean library" })).toBeVisible();
  await page.getByRole("button", { name: "Search titles" }).click();
  const search = page.getByRole("searchbox");
  await expect(search).toBeFocused();
  expect(
    await search.evaluate((field) => parseFloat(getComputedStyle(field).fontSize)),
  ).toBeGreaterThanOrEqual(16);
  await page.getByRole("button", { name: "Back to Sheet" }).click();
  await page.getByRole("button", { name: "Delete sheet", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeInViewport({ ratio: 1 });
});
