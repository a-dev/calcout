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
