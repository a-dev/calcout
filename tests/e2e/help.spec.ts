import { expect, test } from "@playwright/test";

test("Help is a prerendered reference with stable anchors and no external scripts", async ({
  page,
  baseURL,
}) => {
  const origin = new URL(baseURL!).origin;
  const fonts: string[] = [];
  const unexpectedRequests: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    const type = request.resourceType();
    if (url.origin !== origin) unexpectedRequests.push(url.href);
    else if (type === "font") fonts.push(url.pathname);
    else if (type !== "document" && type !== "stylesheet") unexpectedRequests.push(url.href);
  });

  await page.goto("/calcout/help/");
  await expect(page.getByRole("heading", { level: 1, name: "Help" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Your data" })).toHaveCount(0);
  await expect(page.getByRole("table", { name: "Built-in functions" })).toContainText("factorial");
  await expect(page.getByRole("table", { name: "Which colons define Variables?" })).toContainText(
    "TODO: buy milk",
  );
  const atkinsonFonts = await page.evaluate(() =>
    [...document.styleSheets]
      .flatMap((sheet) => [...sheet.cssRules])
      .filter((rule) => rule instanceof CSSFontFaceRule)
      .filter((rule) => rule.style.fontFamily.includes("Atkinson Hyperlegible Next"))
      .map((rule) => rule.style.getPropertyValue("src").match(/url\("([^"]+)"\)/u)?.[1])
      .filter((url) => url !== undefined),
  );
  expect(atkinsonFonts).toHaveLength(4);
  for (const font of atkinsonFonts)
    expect(font).toMatch(/^\/calcout\/_astro\/fonts\/[^/]+\.woff2$/u);
  expect(new Set(fonts)).toEqual(new Set(atkinsonFonts));
  expect(unexpectedRequests).toEqual([]);
  await expect(page.locator("script[src]")).toHaveCount(0);

  const tokenTreatments = await page.evaluate(() => {
    const treatment = (selector: string) => {
      const element = document.querySelector(selector);
      if (!(element instanceof HTMLElement)) return null;
      const style = getComputedStyle(element);
      return `${style.color}|${style.fontStyle}|${style.fontWeight}`;
    };
    return [
      treatment(".cm-calcout-line-reference"),
      treatment(".cm-calcout-silenced"),
      treatment(".cm-calcout-invalid"),
    ];
  });
  expect(tokenTreatments.every((treatment) => treatment !== null)).toBe(true);
  expect(new Set(tokenTreatments).size).toBe(3);

  const missingAnchors = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLAnchorElement>('a[href^="#"]')]
      .map((anchor) => anchor.hash.slice(1))
      .filter((id) => document.getElementById(id) === null),
  );
  expect(missingAnchors).toEqual([]);
});

test("About separates Privacy from Help and offers two ways to close", async ({ page }) => {
  await page.goto("/calcout/");
  const about = page.getByRole("button", { name: "About" });
  const dialog = page.getByRole("dialog");
  await about.click();
  await expect(dialog.getByRole("navigation", { name: "Help topics" })).not.toContainText(
    "Privacy",
  );
  await expect(dialog.getByRole("link", { name: "Privacy" })).toHaveAttribute(
    "href",
    "/calcout/privacy/",
  );
  await expect(dialog.getByRole("link", { name: "@a-dev" })).toHaveAttribute(
    "href",
    "https://github.com/a-dev",
  );
  await expect(dialog.getByRole("button", { name: "Close", exact: true })).toHaveCount(2);
  await dialog.getByText("Close", { exact: true }).click();
  await expect(dialog).toBeHidden();
  await about.click();
  await dialog.getByTestId("ui-dialog-close").click();
  await expect(dialog).toBeHidden();
});

test("About opens Help from the keyboard", async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 800 });
  await page.goto("/calcout/");
  await expect(page.getByRole("textbox", { name: "Sheet", exact: true })).toBeFocused();
  await expect(page.locator("footer").getByRole("link", { name: "Help" })).toHaveCount(0);
  await page.locator("footer").getByRole("button", { name: "About" }).press("Enter");
  const help = page.getByRole("dialog").getByRole("link", { name: "Open Help" });
  await expect(help).toHaveCount(1);

  await expect(help).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/calcout\/help\/$/u);
  await expect(page.getByText("The Library lists Sheets")).toBeVisible();
});

test("Help and the editor use the same classes for word operators", async ({ page }) => {
  const source = "100 divided by 4";
  const tokenSelector = ".cm-calcout-number, .cm-calcout-operator-word";
  await page.goto("/calcout/help/");
  const helpLine = page.locator("figure code").getByText(source, { exact: true });
  const helpTokens = await helpLine
    .locator(tokenSelector)
    .evaluateAll((tokens) => tokens.map((token) => [token.textContent, token.className]));
  expect(helpTokens).toEqual([
    ["100", "cm-calcout-number"],
    ["divided", "cm-calcout-operator-word"],
    ["by", "cm-calcout-operator-word"],
    ["4", "cm-calcout-number"],
  ]);

  await page.goto("/calcout/");
  await page.getByRole("button", { name: "New Sheet" }).click();
  const editor = page.locator(".cm-content");
  await editor.click();
  await page.keyboard.insertText(source);
  await expect(editor.locator(".cm-calcout-result")).toHaveText("25");
  const editorTokens = await editor
    .locator(tokenSelector)
    .evaluateAll((tokens) => tokens.map((token) => [token.textContent, token.className]));
  expect(editorTokens).toEqual(helpTokens);
});

test("a large pasted Line keeps its word operators and Result", async ({ context, page }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/calcout/");
  await page.getByRole("button", { name: "New Sheet" }).click();
  const editor = page.locator(".cm-content");
  await editor.click();
  const source = `Bought ${"1 plus ".repeat(600)}1`;
  await page.evaluate((text) => navigator.clipboard.writeText(text), source);
  await page.keyboard.press("ControlOrMeta+v");
  await expect(editor.locator(".cm-calcout-operator-word").first()).toHaveText("plus");
  await expect(editor.locator(".cm-calcout-result")).toHaveText("601");
});

test("narrow layout opens About from the Sheet and Library", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/calcout/");
  const about = page.locator("footer").getByRole("button", { name: "About" });
  const sheetAbout = page.locator('[data-pane="sheet"]').getByRole("button", { name: "About" });
  await expect(about).toBeHidden();
  await expect(sheetAbout).toHaveText("?");
  await sheetAbout.click();
  await expect(page.getByRole("dialog", { name: "About Calcout" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(sheetAbout).toBeFocused();
  await page.getByRole("button", { name: "Back to Library" }).click();
  await expect(sheetAbout).toBeHidden();
  await expect(about).toHaveCSS("font-size", "18px");
  await expect(page.getByRole("button", { name: "New Sheet" })).toHaveCSS("font-size", "18px");
  await expect(page.getByRole("banner").getByRole("link", { name: "Help" })).toHaveCount(0);
  await about.click();
  await expect(page.getByRole("dialog").getByRole("link", { name: "Open Help" })).toBeVisible();
});

test("phone Help contains horizontal scrolling to the function table", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/calcout/help/");

  const layout = await page.evaluate(() => {
    const contents = document.querySelector("nav");
    const functions = document.querySelector(
      '[role="region"][aria-label="Built-in functions table"]',
    );
    const line = document.querySelector("article figure > div > div");
    const source = line?.querySelector("code");
    const result = line?.querySelector(":scope > span:last-child");
    return {
      contentsPosition: contents === null ? null : getComputedStyle(contents).position,
      pageWidth: document.documentElement.scrollWidth,
      viewportWidth: document.documentElement.clientWidth,
      functionsScroll: functions === null ? null : functions.scrollWidth > functions.clientWidth,
      resultBelowSource:
        source === null || source === undefined || result === null || result === undefined
          ? null
          : result.getBoundingClientRect().top >= source.getBoundingClientRect().bottom,
    };
  });

  expect(layout).toEqual({
    contentsPosition: "static",
    pageWidth: 390,
    viewportWidth: 390,
    functionsScroll: true,
    resultBelowSource: true,
  });
});

for (const theme of ["light", "dark"] as const) {
  test(`Help links show focus indicators — ${theme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await page.goto("/calcout/help/");

    const focusReports = await page.evaluate(() => {
      const toc = document.querySelector("nav a");
      const back = [...document.querySelectorAll<HTMLAnchorElement>('a[href="/calcout/"]')];
      const targets = [toc, ...back];
      return targets.map((target) => {
        if (!(target instanceof HTMLElement)) return null;
        target.focus();
        const style = getComputedStyle(target);
        return {
          width: Number.parseFloat(style.outlineWidth),
          style: style.outlineStyle,
          color: style.outlineColor,
        };
      });
    });

    expect(focusReports).toHaveLength(4);
    for (const report of focusReports) {
      expect(report).not.toBeNull();
      expect(report!.width).toBeGreaterThanOrEqual(2);
      expect(report!.style).not.toBe("none");
      expect(report!.color).not.toBe("rgba(0, 0, 0, 0)");
    }
  });
}

test("Help and the app navigate both ways while offline", async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto("http://127.0.0.1:4321/calcout/help/");
  await page.evaluate(async () => {
    const unrelated = await caches.open("another-app");
    await unrelated.put("/calcout/favicon.svg", new Response("another app's icon"));
    await caches.open("calcout:%2Fother%2F:previous");
    await caches.open("calcout:%2Fcalcout%2F:previous");
  });
  await page.goto("http://127.0.0.1:4321/calcout/");
  const scope = await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    if (navigator.serviceWorker.controller === null) {
      await new Promise<void>((resolve) =>
        navigator.serviceWorker.addEventListener("controllerchange", () => resolve(), {
          once: true,
        }),
      );
    }
    return new URL(registration.scope).pathname;
  });
  expect(scope).toBe("/calcout/");

  await expect
    .poll(() => page.evaluate(() => caches.has("calcout:%2Fcalcout%2F:previous")))
    .toBe(false);
  const keys = await page.evaluate(() => caches.keys());
  expect(keys).toContain("another-app");
  expect(keys).toContain("calcout:%2Fother%2F:previous");

  await context.setOffline(true);
  const icon = await page.evaluate(async () => (await fetch("/calcout/favicon.svg")).text());
  expect(icon).toContain("<svg");
  await page.getByRole("button", { name: "About" }).click();
  await page.getByRole("dialog").getByRole("link", { name: "Open Help" }).click();
  await expect(page).toHaveURL(/\/calcout\/help\/$/u);
  await expect(page.getByRole("navigation").getByRole("link", { name: "Privacy" })).toBeVisible();
  await page.getByRole("link", { name: "Back to Calcout" }).first().click();
  await expect(page.locator(".cm-content")).toBeVisible();
  await page.getByRole("button", { name: "About" }).click();
  await page.getByRole("dialog").getByRole("link", { name: "Privacy" }).click();
  await expect(page).toHaveURL(/\/calcout\/privacy\/$/u);
  await expect(page.getByRole("heading", { level: 1, name: "Privacy" })).toBeVisible();
  await expect(page.getByText("Your Sheets stay in your browser")).toBeVisible();
  await page.goto("/calcout/privacy");
  await expect(page.getByRole("heading", { name: "Deleting data" })).toBeVisible();
  await context.close();
});

test("both Help URL forms resolve to Help rather than the app shell", async ({ page }) => {
  for (const path of ["/calcout/help", "/calcout/help/"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1, name: "Help" })).toBeVisible();
    await expect(page.locator(".cm-content")).toHaveCount(0);
  }
});

test("Help links to a specific topic and back to the menu on phones", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/calcout/help/");
  const menu = page.getByRole("navigation", { name: "On this page" });
  await menu.getByRole("link", { name: "Percentages" }).click();
  await expect(page.locator("#percentages")).toBeInViewport();
  await page
    .getByRole("region", { name: "The language" })
    .getByRole("link", { name: "Back to contents" })
    .click();
  await expect(menu).toBeInViewport();
});

test("Help hides the contents link where the menu stays on screen", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/calcout/help/");
  await expect(page.getByRole("link", { name: "Back to contents" }).first()).toBeHidden();
});

test("the Help logo opens Calcout from the keyboard", async ({ page }) => {
  await page.goto("/calcout/help/");
  await page.getByRole("link", { name: "Calcout home" }).press("Enter");
  await expect(page).toHaveURL(/\/calcout\/$/u);
  await expect(page.locator(".cm-content")).toBeVisible();
});

for (const route of ["help", "privacy"]) {
  test(`${route} respects the saved Theme and follows System`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto(`/calcout/${route}/`);
    await page.evaluate(() => localStorage.setItem("calcout-theme", "dark"));
    await page.reload();
    await expect(page.locator("html")).toHaveCSS("color-scheme", "dark");
    await expect(page.getByRole("link", { name: "Calcout home" })).toBeVisible();
    await page.locator("#topics a").first().click();
    await page.evaluate(() => localStorage.setItem("calcout-theme", "system"));
    await page.reload();
    await expect(page.locator("html")).toHaveCSS("color-scheme", "light");
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(page.locator("html")).toHaveCSS("color-scheme", "dark");
  });
}

test("Help tracks the visible topic independently of the URL and links to Privacy", async ({
  page,
}) => {
  await page.goto("/calcout/help/#percentages");
  const menu = page.getByRole("navigation");
  const active = menu.locator('ul a[aria-current="location"]');
  await expect(active).toHaveText("Percentages");
  for (const [id, label] of [
    ["user-functions", "The language"],
    ["shortcuts", "Keyboard shortcuts"],
    ["money-mode", "The app"],
    ["reading-a-sheet", "Reading a Sheet"],
  ] as const) {
    await page.locator(`#${id}`).evaluate((heading) => heading.scrollIntoView());
    await expect(active).toHaveText(label);
  }
  await menu.getByRole("link", { name: "Privacy" }).click();
  await expect(page).toHaveURL(/\/calcout\/privacy\/$/u);
  await expect(page.getByRole("heading", { name: "Your data" })).toBeVisible();
});
