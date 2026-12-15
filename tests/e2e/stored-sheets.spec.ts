import { readFile } from "node:fs/promises";

import { expect, test, type Page } from "@playwright/test";

async function seedStoredSheets(page: Page, records: object[], selectedId: string) {
  await page.route("**/calcout/seed-storage", (route) =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html>" }),
  );
  await page.goto("seed-storage");

  await page.evaluate(
    async ({ records, selectedId }) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open("calcout", 1);
        request.onupgradeneeded = () =>
          request.result.createObjectStore("sheets", { keyPath: "id" });
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      await new Promise<void>((resolve, reject) => {
        const transaction = db.transaction("sheets", "readwrite");
        const store = transaction.objectStore("sheets");
        for (const record of records) store.add(record);
        transaction.oncomplete = () => resolve();
        transaction.onabort = () => reject(transaction.error);
      });
      db.close();
      localStorage.setItem("calcout.last-open-sheet", selectedId);
    },
    { records, selectedId },
  );
}

test("opens and saves readable Sheets beside unreadable IndexedDB records", async ({ page }) => {
  const current = {
    schema: 1,
    id: "current",
    title: "Current Sheet",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-02T00:00:00.000Z",
    display: { moneyMode: false, precision: 4 },
    lines: [{ id: "line-1", text: "1 + 2", extension: true }],
    extension: { version: 2 },
  };
  const older = {
    ...current,
    schema: 0,
    id: "older",
    title: "Older Sheet",
    createdAt: "legacy timestamp",
  };
  const malformed = { ...current, id: "malformed", lines: [{ id: "missing-text" }] };
  const newer = { ...current, id: "newer", schema: 2, lines: "new format" };
  await seedStoredSheets(page, [current, older, malformed, newer], current.id);

  async function storedRecords() {
    return page.evaluate(async (): Promise<unknown[]> => {
      const database = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open("calcout");
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      try {
        return await new Promise<unknown[]>((resolve, reject) => {
          const request = database.transaction("sheets").objectStore("sheets").getAll();
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
      } finally {
        database.close();
      }
    });
  }

  await page.goto("./");
  const title = page.getByLabel("Sheet title");
  await expect(title).toHaveValue(current.title);
  await expect(
    page.getByText("Calcout could not open some Sheets.", { exact: false }).first(),
  ).toBeVisible();
  await expect(page.getByText("This tab is out of date", { exact: false }).first()).toBeVisible();
  expect(await storedRecords()).toEqual([current, malformed, newer, older]);

  await title.fill("Current Sheet edited");
  await expect
    .poll(storedRecords)
    .toEqual([
      { ...current, title: "Current Sheet edited", updatedAt: expect.any(String) },
      malformed,
      newer,
      older,
    ]);

  await page.evaluate(() => localStorage.setItem("calcout.last-open-sheet", "older"));
  await page.reload();
  await expect(title).toHaveValue(older.title);
  await title.fill("Older Sheet edited");
  const expectedRecords = [
    { ...current, title: "Current Sheet edited", updatedAt: expect.any(String) },
    malformed,
    newer,
    { ...older, schema: 1, title: "Older Sheet edited", updatedAt: expect.any(String) },
  ];
  await expect.poll(storedRecords).toEqual(expectedRecords);
  await page.reload();
  await expect(title).toHaveValue("Older Sheet edited");
  expect(await storedRecords()).toEqual(expectedRecords);
});

for (const action of ["Download", "Export Library"]) {
  test(`${action} round-trips legacy Sheet timestamps through Import`, async ({ page }) => {
    const normal = {
      schema: 1,
      id: "normal",
      title: "Normal Sheet",
      createdAt: "2025-11-08T10:15:00+04:00",
      updatedAt: "2025-11-10T16:30:00-05:00",
      display: { moneyMode: false },
      lines: [{ id: "line-1", text: "1 + 2" }],
    };
    const legacy = {
      ...normal,
      id: "legacy",
      title: "Legacy Sheet",
      createdAt: "2025-11-08",
      updatedAt: "2025-11-09",
    };
    await seedStoredSheets(page, [normal, legacy], legacy.id);
    await page.goto("./");
    await expect(page.getByLabel("Sheet title")).toHaveValue(legacy.title);

    const single = action === "Download";
    await page.getByRole("button", { name: single ? "Sheet actions" : "About" }).click();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole(single ? "menuitem" : "button", { name: action, exact: true }).click(),
    ]);
    const path = await download.path();
    const exported: unknown = JSON.parse(await readFile(path, "utf8"));

    if (single) await page.getByRole("button", { name: "About" }).click();
    await page.getByLabel("Choose an Export File").setInputFiles(path);
    const sheetCount = single ? "1 Sheet" : "2 Sheets";
    await page.getByRole("button", { name: `Import ${sheetCount}` }).click({ timeout: 5000 });
    await expect(page.getByText(`Imported ${sheetCount}.`, { exact: true })).toBeVisible();

    const exportedLegacy = {
      ...legacy,
      createdAt: "2025-11-08T00:00:00.000Z",
      updatedAt: "2025-11-09T00:00:00.000Z",
    };
    const expectedSheets = single ? [exportedLegacy] : [normal, exportedLegacy];
    expect(exported).toMatchObject({ sheets: expect.arrayContaining(expectedSheets) });
  });
}
