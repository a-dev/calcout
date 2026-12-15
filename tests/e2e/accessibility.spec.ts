import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const WIDE = { width: 1180, height: 800 };
const NARROW = { width: 390, height: 780 };

type Theme = "light" | "dark";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(async () => {
    localStorage.clear();
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.deleteDatabase("calcout");
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
      request.onblocked = () => resolve();
    });
  });
});

async function boot(page: Page, theme: Theme) {
  await page.addInitScript((value) => localStorage.setItem("calcout-theme", value), theme);
  await page.goto("/calcout/");
  await expect(page.locator(".cm-content")).toBeVisible();
  const backToLibrary = page.getByRole("button", { name: "Back to Library" });
  if (await backToLibrary.isVisible()) await backToLibrary.click();
  await page.getByRole("button", { name: "Load demo sheet" }).click();
  await expect(page.locator(".cm-calcout-result").first()).toBeVisible();

  const toast = page.locator('[role="alertdialog"]');
  const close = toast.getByRole("button", { name: "Close" });
  if (await close.count()) await close.first().click();
  await expect(toast).toHaveCount(0);
}

function scan(page: Page) {
  return new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .disableRules(["aria-hidden-focus"]);
}

async function waitForTransitions(page: Page) {
  await page.evaluate(async () => {
    const dialog = document.querySelector('[data-testid="ui-dialog-popup"]');
    if (!dialog) throw new Error("The dialog should be mounted before scanning it");
    const backdrop = dialog.parentElement?.querySelector('[role="presentation"][data-open]');
    const elements = backdrop ? [dialog, backdrop] : [dialog];
    await Promise.all(
      elements
        .flatMap((element) => element.getAnimations({ subtree: true }))
        .filter((animation) => animation.playState === "running")
        .map((animation) => animation.finished.catch(() => undefined)),
    );
  });
}

for (const theme of ["light", "dark"] as const) {
  for (const [layout, viewport] of [
    ["wide", WIDE],
    ["narrow", NARROW],
  ] as const) {
    test(`Help passes axe — ${layout}, ${theme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: theme });
      await page.setViewportSize(viewport);
      await page.goto("/calcout/help/");
      await expect(page.getByRole("heading", { level: 1, name: "Help" })).toBeVisible();
      expect((await scan(page).analyze()).violations).toEqual([]);
    });
  }

  test(`the Sheet and Library pass axe — wide, ${theme}`, async ({ page }) => {
    await page.setViewportSize(WIDE);
    await boot(page, theme);
    const results = await scan(page).analyze();
    expect(results.violations).toEqual([]);
  });

  test(`the Sheet and Library pass axe — narrow, ${theme}`, async ({ page }) => {
    await page.setViewportSize(NARROW);
    await boot(page, theme);
    expect((await scan(page).analyze()).violations).toEqual([]);
    await page.getByRole("button", { name: "Back to Library" }).click();
    await expect(page.getByRole("button", { name: "New Sheet" })).toBeVisible();
    expect((await scan(page).analyze()).violations).toEqual([]);
  });

  test(`the About panel passes axe — ${theme}`, async ({ page }) => {
    await page.setViewportSize(WIDE);
    await boot(page, theme);
    await page.getByRole("button", { name: "About" }).click();
    await expect(page.getByRole("heading", { name: "About Calcout" })).toBeVisible();
    await expect(page.getByTestId("ui-dialog-popup")).toHaveCSS("opacity", "1");
    await waitForTransitions(page);
    expect((await scan(page).analyze()).violations).toEqual([]);
  });

  test(`the delete confirmation passes axe — ${theme}`, async ({ page }) => {
    await page.setViewportSize(WIDE);
    await boot(page, theme);
    await page.getByRole("button", { name: "Delete", exact: true }).click();
    await expect(page.getByRole("heading", { name: /^Delete / })).toBeVisible();
    await waitForTransitions(page);
    expect((await scan(page).analyze()).violations).toEqual([]);
  });
}

test("focus order reads Library → Sheet header → editor at the wide layout", async ({ page }) => {
  await page.setViewportSize(WIDE);
  await boot(page, "light");
  await page.locator("body").click({ position: { x: 2, y: 2 } });

  const reached: string[] = [];
  for (let step = 0; step < 24; step += 1) {
    await page.keyboard.press("Tab");
    reached.push(
      await page.evaluate(() => {
        const active = document.activeElement;
        if (active === null) return "none";
        const labelled =
          active instanceof HTMLInputElement ? active.labels?.[0]?.textContent : null;
        const label =
          active.getAttribute("aria-label") ??
          labelled ??
          active.getAttribute("placeholder") ??
          active.textContent?.trim().slice(0, 24) ??
          "";
        return `${active.tagName.toLowerCase()}:${label.trim()}`;
      }),
    );
  }

  const index = (needle: string) => reached.findIndex((entry) => entry.includes(needle));
  expect(index("New Sheet")).toBeGreaterThanOrEqual(0);
  expect(index("Search titles")).toBeGreaterThan(index("New Sheet"));
  expect(index("Sheet title")).toBeGreaterThan(index("Search titles"));
  expect(index("Delete")).toBeGreaterThan(index("Sheet title"));
  expect(index("Export Library")).toBe(-1);
  expect(index("About")).toBeGreaterThan(index("Delete"));
  expect(index("Money Mode")).toBeGreaterThan(index("About"));
  expect(index("div:Sheet")).toBeGreaterThan(index("Money Mode"));
});

test("every control in the shell has a visible focus indicator", async ({ page }) => {
  await page.setViewportSize(WIDE);
  await boot(page, "light");
  await page.locator("body").click({ position: { x: 2, y: 2 } });

  const missing: string[] = [];
  for (let step = 0; step < 10; step += 1) {
    await page.keyboard.press("Tab");
    const report = await page.evaluate(() => {
      const active = document.activeElement as HTMLElement | null;
      if (active === null || active === document.body) return null;
      if (active.classList.contains("cm-content")) return null;
      const style = getComputedStyle(active);
      const outline =
        style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0
          ? parseFloat(style.outlineWidth)
          : 0;
      const boxShadow =
        style.boxShadow !== "none" || getComputedStyle(active.parentElement!).boxShadow !== "none";
      const name = active.getAttribute("aria-label") ?? active.textContent?.trim().slice(0, 20);
      return { ok: outline > 0 || boxShadow, name: `${active.tagName.toLowerCase()}:${name}` };
    });
    if (report !== null && !report.ok) missing.push(report.name);
  }

  expect(missing).toEqual([]);
});
