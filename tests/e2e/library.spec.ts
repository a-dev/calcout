import { readFile } from "node:fs/promises";

import { expect, test, type BrowserContext } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(async () => {
    if (sessionStorage.getItem("calcout-e2e-cleared") === "true") return;
    sessionStorage.setItem("calcout-e2e-cleared", "true");
    localStorage.clear();
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.deleteDatabase("calcout");
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
      request.onblocked = () => resolve();
    });
  });
});

test("a Sheet autosaves, reloads, and supports its lifecycle actions", async ({ page }) => {
  await page.goto("/calcout/");
  await expect(page.getByRole("button", { name: "New Sheet" })).toBeVisible();
  await page.getByRole("button", { name: "New Sheet" }).click();
  const title = page.getByLabel("Sheet title");
  await title.fill("Monthly plan");
  await page.locator(".cm-content").click();
  await page.keyboard.type("2 + 2");
  await expect(page.locator("output[role=status]")).toHaveText("Result: 4");
  await page.waitForTimeout(650);
  await page.reload();
  await expect(page.getByLabel("Sheet title")).toHaveValue("Monthly plan");

  await page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("calcout");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const transaction = database.transaction("sheets", "readwrite");
    const store = transaction.objectStore("sheets");
    const sheet = await new Promise<Record<string, unknown>>((resolve, reject) => {
      const request = store.getAll();
      request.onsuccess = () =>
        resolve(request.result.find((item) => item.title === "Monthly plan"));
      request.onerror = () => reject(request.error);
    });
    store.put({ ...sheet, futureDisplaySetting: { precision: 4 } });
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    });
    database.close();
  });
  await page.reload();
  await page.getByLabel("Sheet title").fill("Monthly plan revised");
  await page.waitForTimeout(650);
  expect(
    await page.evaluate(async () => {
      const database = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open("calcout");
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const transaction = database.transaction("sheets", "readonly");
      const sheet = await new Promise<Record<string, unknown>>((resolve, reject) => {
        const request = transaction.objectStore("sheets").getAll();
        request.onsuccess = () =>
          resolve(request.result.find((item) => item.title === "Monthly plan revised"));
        request.onerror = () => reject(request.error);
      });
      database.close();
      return sheet.futureDisplaySetting;
    }),
  ).toEqual({ precision: 4 });

  await page.getByRole("button", { name: "Duplicate" }).click();
  await expect(page.getByLabel("Sheet title")).toHaveValue("Monthly plan revised copy");
  await page
    .getByRole("listitem")
    .filter({ has: page.getByLabel("Sheet title") })
    .getByRole("button", { name: "Delete", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Delete Monthly plan revised copy?" }),
  ).toBeVisible();
  await expect(page.getByText("This cannot be undone. Calcout has no Trash.")).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByLabel("Sheet title")).toHaveValue("Monthly plan revised");
});

test("Delete asks for confirmation even when the Sheet body is blank", async ({ page }) => {
  await page.goto("/calcout/");
  await page.getByRole("button", { name: "New Sheet" }).click();
  const requestDelete = page
    .getByRole("listitem")
    .filter({ has: page.getByLabel("Sheet title") })
    .getByRole("button", { name: "Delete", exact: true });
  const dialog = page.getByRole("dialog");
  await requestDelete.click();
  await expect(dialog).toHaveAccessibleName("Delete Untitled?");
  await dialog.getByRole("button", { name: "Cancel" }).click();

  const title = page.getByLabel("Sheet title");
  await title.fill("Budget");
  const moneyMode = page.getByRole("checkbox", { name: "Money Mode" });
  await moneyMode.check();
  await requestDelete.click();
  await expect(dialog).toHaveAccessibleName("Delete Budget?");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(title).toHaveValue("Budget");
  await expect(moneyMode).toBeChecked();

  await requestDelete.click();
  await dialog.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "Budget" })).toHaveCount(0);
  await expect(title).not.toHaveValue("Budget");
});

test("an unavailable IndexedDB reports truthfully and leaves the in-memory Sheet usable", async ({
  browser,
}) => {
  const context = await browser.newContext();
  await context.addInitScript(() => {
    Object.defineProperty(window, "indexedDB", { configurable: true, value: undefined });
  });
  const page = await context.newPage();
  await page.goto("http://127.0.0.1:4321/calcout/");
  // High-priority toasts carry their message twice — the rendered one and Base
  // UI's visually-hidden alert — so this pins the one on screen.
  await expect(page.getByText("cannot persist").first()).toBeVisible();
  await page.getByRole("button", { name: "New Sheet" }).click();
  await expect(page.getByLabel("Sheet title")).toBeVisible();
  await context.close();
});

test("narrow layout switches between the Library and the open Sheet without a drawer", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/calcout/");
  await expect(page.getByRole("button", { name: "Back to Library" })).toBeVisible();
  await expect(page.getByRole("button", { name: "New Sheet" })).toBeHidden();
  await page.getByRole("button", { name: "Back to Library" }).click();
  await expect(page.getByRole("button", { name: "New Sheet" })).toBeVisible();

  await page.getByRole("button", { name: "Back to Sheet" }).click();
  await expect(page.getByRole("button", { name: "Back to Library" })).toBeVisible();

  await page.getByRole("button", { name: "Back to Library" }).click();
  await page.getByRole("button", { name: "Load demo sheet" }).click();
  await expect(page.getByRole("button", { name: "Back to Library" })).toBeVisible();
  await expect(page.getByLabel("Sheet title")).toHaveAttribute("placeholder", "Calcout demo");
  await page.getByRole("button", { name: "Back to Library" }).click();
  await page.getByRole("button", { name: "Untitled" }).click();
  await expect(page.getByRole("button", { name: "Back to Library" })).toBeVisible();
  await expect(page.getByLabel("Sheet title")).toHaveAttribute("placeholder", "Untitled");
});

test("editing, Money Mode, undo, and external edits refresh the active Result", async ({
  context,
  page,
}) => {
  await page.goto("/calcout/");
  await page.getByRole("button", { name: "Load demo sheet" }).click();
  await page.getByRole("button", { name: "New Sheet" }).click();
  const editor = page.getByRole("textbox", { name: "Sheet", exact: true });
  const announcement = page.locator("output[role=status]");
  const result = page.locator(".cm-calcout-result");
  await expect(editor).toBeFocused();
  await editor.press("1");
  await editor.press("Space");
  await editor.press("/");
  await editor.press("Space");
  await editor.press("3");
  await expect(result).toHaveText("0.333333333333333");
  await expect(announcement).toHaveText("Result: 0.333333333333333");

  await page.getByRole("checkbox", { name: "Money Mode" }).check();
  await expect(result).toHaveText("0.33");
  await expect(announcement).toHaveText("Result: 0.33");
  // Keep the deletion in its own CodeMirror history event. Fast E2E input can
  // otherwise group it with the initial typing and one undo removes everything.
  await page.waitForTimeout(600);
  await editor.press("End");
  await editor.press("Backspace");
  await expect(announcement).toBeEmpty();
  await editor.press("ControlOrMeta+z");
  await expect(page.locator(".cm-line")).toHaveText("1 / 30.33");
  await expect(announcement).toHaveText("Result: 0.33");
  await expect(editor).toBeFocused();
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));

  const other = await context.newPage();
  try {
    await other.goto(page.url());
    await expect(other.locator(".cm-calcout-result")).toHaveText("0.33");
    const remoteEditor = other.getByRole("textbox", { name: "Sheet", exact: true });
    await remoteEditor.press("End");
    await remoteEditor.press("Backspace");
    await remoteEditor.press("4");
    await expect(other.locator(".cm-calcout-result")).toHaveText("0.25");
    await other.evaluate(() => window.dispatchEvent(new Event("pagehide")));
    await expect(result).toHaveText("0.25");
    await expect(announcement).toHaveText("Result: 0.25");
  } finally {
    await other.close();
  }
});

test("remote deletions open the newest remaining Sheet and then the last replacement", async ({
  context,
  page,
}) => {
  await page.goto("/calcout/");
  const editor = page.locator(".cm-content");
  await expect(editor).toBeVisible();
  await page.getByRole("button", { name: "Load demo sheet" }).click();
  await editor.fill("Newest remaining");
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));

  const other = await context.newPage();
  await other.goto(page.url());
  await expect(other.locator(".cm-content")).toHaveText("Newest remaining");
  await other.getByRole("button", { name: "Untitled" }).click();
  await page.getByRole("button", { name: "Untitled" }).click();

  const confirmDelete = async () => {
    await other.getByRole("button", { name: "Delete", exact: true }).click();
    await other.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click();
  };

  await confirmDelete();
  await expect(editor).toHaveText("Newest remaining");
  await confirmDelete();
  await expect(editor).toHaveText("");
  await expect(page.getByLabel("Sheet title")).toHaveAttribute("placeholder", "Untitled");
  await editor.fill("Replacement is editable");
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  await expect(other.locator(".cm-content")).toHaveText("Replacement is editable");
});

test("a new Sheet can be created while the Library is empty", async ({ context, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/calcout/");
  await expect(page.locator(".cm-content")).toBeVisible();
  const other = await context.newPage();
  await other.goto(page.url());
  await expect(other.locator(".cm-content")).toBeVisible();

  await other.evaluate(() => {
    const prototype = IDBObjectStore.prototype;
    const add = Object.getOwnPropertyDescriptor(prototype, "add");
    if (add === undefined) throw new Error("IndexedDB insertion method is missing");
    prototype.add = function () {
      Object.defineProperty(prototype, "add", add);
      throw new Error("Replacement insertion disabled for this attempt");
    };
  });
  await other.getByRole("button", { name: "Delete", exact: true }).click();
  await other.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByText("No Sheets yet.")).toBeVisible();
  await expect(page.getByRole("button", { name: "New Sheet" })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Back to Sheet" })).toHaveCount(0);

  await page.getByRole("button", { name: "New Sheet" }).click();
  const editor = page.locator(".cm-content");
  await editor.fill("Created from the empty Library");
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  await expect(other.getByRole("button", { name: "Created from the empty Library" })).toBeVisible();
});

async function openTabsWithManualSaves(context: BrowserContext) {
  await context.addInitScript(() => {
    const setTimeout = window.setTimeout.bind(window);
    Object.defineProperty(window, "setTimeout", {
      value: (handler: TimerHandler, timeout?: number, ...args: unknown[]) =>
        timeout === 500 ? 0 : setTimeout(handler, timeout, ...args),
    });
  });
  const first = await context.newPage();
  const second = await context.newPage();
  await first.goto("http://127.0.0.1:4321/calcout/");
  await expect(first.getByRole("textbox", { name: "Sheet", exact: true })).toBeFocused();
  await second.goto("http://127.0.0.1:4321/calcout/");
  await expect(second.getByRole("textbox", { name: "Sheet", exact: true })).toBeFocused();
  return { first, second };
}

test("two tabs retain both conflicting texts after reload", async ({ browser }) => {
  const context = await browser.newContext();
  const { first, second } = await openTabsWithManualSaves(context);
  await Promise.all([
    first.locator(".cm-content").fill("First tab edit"),
    second.locator(".cm-content").fill("Second tab edit"),
  ]);
  await Promise.all(
    [first, second].map((page) => page.evaluate(() => window.dispatchEvent(new Event("pagehide")))),
  );

  const copy = first.getByRole("button", { name: /^(First|Second) tab edit \(conflict copy\)$/ });
  await expect(copy.or(first.locator('input[value$=" (conflict copy)"]'))).toBeVisible();
  await first.reload();
  const editor = first.locator(".cm-content");
  const selectedText = await editor.innerText();
  await first
    .getByRole("button", { name: /^(First|Second) tab edit( \(conflict copy\))?$/ })
    .click();
  const otherText = await editor.innerText();
  expect([selectedText, otherText].sort()).toEqual(["First tab edit", "Second tab edit"]);
  await context.close();
});

test("an edit based on a deleted Sheet survives under a fresh ID", async ({ browser }) => {
  const context = await browser.newContext();
  const { first, second } = await openTabsWithManualSaves(context);
  const originalId = await first.evaluate(() => localStorage.getItem("calcout.last-open-sheet"));
  await first.locator(".cm-content").fill("Edit from the other tab");
  await second.getByRole("button", { name: "Delete", exact: true }).click();
  await second.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click();
  await expect(first.getByRole("button", { name: "Untitled" })).toBeVisible();
  await expect(first.locator(".cm-content")).toHaveText("Edit from the other tab");
  await first.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  await expect(first.getByLabel("Sheet title")).toHaveValue(
    "Edit from the other tab (conflict copy)",
  );
  const copyId = await first.evaluate(() => localStorage.getItem("calcout.last-open-sheet"));
  expect(originalId).toBeTruthy();
  expect(copyId).toBeTruthy();
  expect(copyId).not.toBe(originalId);
  await first.reload();
  await expect(first.getByRole("button", { name: "Trip planning" })).toHaveCount(0);
  await expect(first.locator(".cm-content")).toHaveText("Edit from the other tab");
  await context.close();
});

test("Export File round-trips a Library through a real download and upload, additively", async ({
  page,
}) => {
  await page.goto("/calcout/");
  await page.getByRole("button", { name: "Load demo sheet" }).click();
  await page.getByRole("button", { name: "New Sheet" }).click();
  await page.getByLabel("Sheet title").fill("Backup 🧮");
  await page.waitForTimeout(650);

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "About" }).click();
  await page
    .getByRole("region", { name: "Backups & import" })
    .getByRole("button", { name: "Export Library" })
    .click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("library.calcout.json");
  const downloadPath = await download.path();
  expect(downloadPath).not.toBeNull();
  const filePath = downloadPath!;
  const exported = JSON.parse(await readFile(filePath, "utf8")) as Record<string, unknown>;
  expect(exported.schema).toBe(1);
  expect(exported.sheets).toHaveLength(3);
  expect(JSON.stringify(exported)).not.toContain("result");

  const picker = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Import Backup" }).click();
  await (await picker).setFiles(filePath);
  await expect(page.getByText("Nothing already here will be changed.")).toBeVisible();
  await page.getByRole("button", { name: "Import 3 Sheets" }).click();
  await expect(page.getByText("Imported 3 Sheets.", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByLabel("Sheet title")).toHaveValue("Backup 🧮");
  await expect(page.getByRole("button", { name: "Backup 🧮" })).toHaveCount(1);
});

test("unknown fields survive import, IndexedDB reload, and re-export", async ({ page }) => {
  await page.goto("/calcout/");
  const source = {
    schema: 1,
    exportedAt: "2026-07-27T12:00:00.000Z",
    futureEnvelope: { writer: "other-tool", revision: 3 },
    sheets: [
      {
        schema: 1,
        id: "sender-sheet",
        title: "Imported <script>",
        createdAt: "2026-07-20T09:00:00.000Z",
        updatedAt: "2026-07-20T09:00:00.000Z",
        display: { moneyMode: false },
        lines: [{ id: "sender-line", text: "<script>never execute()</script>" }],
        futureDisplaySetting: { precision: 4 },
      },
      {
        schema: 1,
        id: "second-sender-sheet",
        title: "Second imported Sheet",
        createdAt: "2026-07-20T09:00:00.000Z",
        updatedAt: "2026-07-20T09:00:00.000Z",
        display: { moneyMode: false },
        lines: [{ id: "second-sender-line", text: "5 + 5" }],
      },
    ],
  };
  await page.getByRole("button", { name: "About" }).click();
  await page.getByLabel("Choose an Export File").setInputFiles({
    name: "future.calcout.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(source)),
  });
  await page.getByRole("button", { name: "Import 2 Sheets" }).click();
  await expect(page.getByText("Imported 2 Sheets.", { exact: true })).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Imported <script>" }).click();
  await expect(page.locator(".cm-content")).toContainText("<script>never execute()</script>");

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "About" }).click();
  await page
    .getByRole("region", { name: "Backups & import" })
    .getByRole("button", { name: "Export Library" })
    .click();
  const download = await downloadPromise;
  const exportPath = await download.path();
  expect(exportPath).not.toBeNull();
  const reexported = JSON.parse(await readFile(exportPath!, "utf8")) as Record<string, unknown>;
  expect(reexported.futureEnvelope).toEqual({ writer: "other-tool", revision: 3 });
  expect(reexported.sheets).toHaveLength(3);
  expect(reexported.sheets).toEqual(
    expect.arrayContaining([expect.objectContaining({ futureDisplaySetting: { precision: 4 } })]),
  );
});

test("About holds app-level actions and Escape dismisses it", async ({ page }) => {
  await page.goto("/calcout/");
  await page.getByRole("button", { name: "About" }).click();
  await expect(page.getByRole("dialog", { name: "About" })).toBeVisible();
  await expect(page.getByText("built by @a-dev")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "About" })).toBeHidden();
});

test("the installed app hard-reloads and evaluates while offline", async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto("http://127.0.0.1:4321/calcout/");
  await page.getByRole("button", { name: "New Sheet" }).click();
  await page.getByLabel("Sheet title").fill("Offline Sheet");
  await page.locator(".cm-content").click();
  await page.keyboard.type("2 + 2");
  await expect(page.locator("output[role=status]")).toHaveText("Result: 4");
  await page.waitForTimeout(650);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (navigator.serviceWorker.controller !== null) return;
    await new Promise<void>((resolve) => {
      navigator.serviceWorker.addEventListener("controllerchange", () => resolve(), { once: true });
    });
  });
  expect(
    await page.evaluate(async () => (await caches.match("/calcout/index.html")) !== undefined),
  ).toBe(true);
  const precachedModules = await page.evaluate(async () => {
    const island = document.querySelector("astro-island");
    const urls = [
      island?.getAttribute("component-url"),
      island?.getAttribute("renderer-url"),
    ].filter((url): url is string => url !== null);
    return Promise.all(urls.map(async (url) => (await caches.match(url)) !== undefined));
  });
  expect(precachedModules).toEqual([true, true]);

  const failedRequests: string[] = [];
  const consoleErrors: string[] = [];
  page.on("requestfailed", (request) => failedRequests.push(request.url()));
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  await context.setOffline(true);
  await page.reload();
  await page.waitForTimeout(1_000);
  expect(failedRequests).toEqual([]);
  expect(consoleErrors).toEqual([]);
  await expect(page.getByLabel("Sheet title")).toHaveValue("Offline Sheet");
  await page.locator(".cm-content").click();
  await page.keyboard.press("Control+End");
  await page.keyboard.type("\n3 + 3");
  await expect(page.locator("output[role=status]")).toHaveText("Result: 6");
  await context.close();
});

test("About requests persistence only on click and keeps the quota warning visible", async ({
  page,
}) => {
  await page.addInitScript(() => {
    let attempts = 0;
    navigator.storage.persisted = async () => false;
    navigator.storage.estimate = async () => ({ usage: 90, quota: 100 });
    navigator.storage.persist = async () => {
      attempts++;
      if (attempts === 1) return false;
      if (attempts === 2) throw new Error("Storage request failed");
      return true;
    };
  });
  await page.goto("/calcout/");
  await page.getByRole("button", { name: "About" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Persistent storage is off");
  await expect(dialog).toContainText("Enable persistent storage to prevent this.");
  const backups = dialog.getByRole("region", { name: "Backups & import" });
  await expect(backups.getByRole("button", { name: "Import Backup" })).toBeVisible();
  await dialog.getByRole("button", { name: "Enable persistent storage" }).click();
  await expect(dialog).toContainText(
    "Some browsers are more likely to grant persistent storage after installation.",
  );
  await page.evaluate(() =>
    window.dispatchEvent(new Event("beforeinstallprompt", { cancelable: true })),
  );
  await expect(dialog).toContainText("Install Calcout, then try again.");
  await expect(dialog.getByRole("button", { name: "Install Calcout" })).toBeVisible();
  const retry = dialog.getByRole("button", { name: "Try again" });
  await retry.click();
  await expect(dialog).toContainText("Calcout could not request persistent storage");
  await retry.click();
  await expect(dialog).toContainText("Persistent storage is on");
  await expect(dialog).toContainText("Storage is nearly full");
  await expect(backups).toContainText(
    "Download a copy of your library or add sheets from a backup.",
  );
  await expect(retry).toHaveCount(0);
});

test("About reports persistence even when the browser cannot estimate space", async ({ page }) => {
  await page.addInitScript(() => {
    navigator.storage.persisted = async () => true;
    navigator.storage.estimate = async () => {
      throw new Error("No quota estimate");
    };
  });
  await page.goto("/calcout/");
  await page.getByRole("button", { name: "About" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Persistent storage is on");
  await expect(dialog.getByRole("button", { name: "Enable persistent storage" })).toHaveCount(0);
});

test("Delete sheet in the editor confirms the active Sheet and allows cancellation", async ({
  page,
}) => {
  await page.goto("/calcout/");
  await page.getByRole("button", { name: "New Sheet" }).click();
  await page.getByLabel("Sheet title").fill("Dinner");
  await page.setViewportSize({ width: 320, height: 640 });
  const remove = page.getByRole("button", { name: "Delete sheet" });
  await expect(remove).toBeInViewport({ ratio: 1 });
  await remove.click();
  const dialog = page.getByRole("dialog", { name: "Delete Dinner?" });
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("heading", { name: "Dinner" })).toBeVisible();
  await remove.click();
  await dialog.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("heading", { name: "Untitled" })).toBeVisible();
});

test("Clean library confirms, removes all Sheets across tabs and persists one blank Sheet", async ({
  page,
  context,
}) => {
  await page.goto("/calcout/");
  await page.getByRole("button", { name: "Load demo sheet" }).click();
  await page.getByRole("button", { name: "New Sheet" }).click();
  await page.getByLabel("Sheet title").fill("Dinner");
  const clean = page.getByRole("button", { name: "Clean library" });
  const searchIcon = await page
    .getByRole("button", { name: "Search titles" })
    .locator("svg")
    .boundingBox();
  const duplicateIcon = await page
    .locator('[aria-current="page"]')
    .getByRole("button", { name: "Duplicate" })
    .locator("svg")
    .boundingBox();
  expect(searchIcon).toMatchObject({
    x: duplicateIcon!.x,
    width: duplicateIcon!.width,
    height: duplicateIcon!.height,
  });
  const libraryIcon = await clean.locator("svg").boundingBox();
  const sheetIcon = await page
    .locator('[aria-current="page"]')
    .getByRole("button", { name: "Delete", exact: true })
    .locator("svg")
    .boundingBox();
  expect(libraryIcon).toMatchObject({
    x: sheetIcon!.x,
    width: sheetIcon!.width,
    height: sheetIcon!.height,
  });
  await clean.click();
  const dialog = page.getByRole("dialog", { name: "Clean library?" });
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(page.locator("[data-sheet-id]")).toHaveCount(3);
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  const other = await context.newPage();
  await other.goto(page.url());
  await expect(other.locator("[data-sheet-id]")).toHaveCount(3);
  await page.locator(".cm-content").fill("Pending edit");
  await clean.click();
  await dialog.getByRole("button", { name: "Remove all Sheets" }).click();
  await expect(dialog).toBeHidden();
  await expect(other.locator("[data-sheet-id]")).toHaveCount(1);
  await expect(other.locator(".cm-content")).toHaveText("");
  await page.reload();
  await expect(page.locator("[data-sheet-id]")).toHaveCount(1);
  await expect(page.getByLabel("Sheet title")).toHaveAttribute("placeholder", "Untitled");
  await expect(page.locator(".cm-content")).toHaveText("");
});
