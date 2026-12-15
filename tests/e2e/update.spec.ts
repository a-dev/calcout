import { expect, test, type Page } from "@playwright/test";

const UPDATE_READY = "Update ready.";

function notifications(page: Page) {
  return page.getByRole("region", { name: "Notifications" });
}

function reloadButton(page: Page) {
  return notifications(page)
    .locator("button")
    .filter({ hasText: /^Reload$/u });
}

async function stageUpdate(page: Page) {
  await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    const url = new URL("service-worker.js?update=2", registration.scope);
    localStorage.setItem("calcout-test-worker", url.href);
    await navigator.serviceWorker.register(url, { scope: registration.scope });
  });
}

test.beforeEach(async ({ context, page }) => {
  await context.addInitScript(() => {
    const register = navigator.serviceWorker.register.bind(navigator.serviceWorker);
    navigator.serviceWorker.register = (url, options) =>
      register(localStorage.getItem("calcout-test-worker") ?? url, options);

    const setTimeout = window.setTimeout.bind(window);
    Object.defineProperty(window, "setTimeout", {
      value: (handler: TimerHandler, timeout?: number, ...args: unknown[]) =>
        setTimeout(handler, timeout === 500 ? 60_000 : timeout, ...args),
    });
  });

  await page.goto("/calcout/");
  await expect(page.locator(".cm-content")).toBeVisible();
  const scope = await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    return new URL(registration.scope).pathname;
  });
  expect(scope).toBe("/calcout/");
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await expect(notifications(page).getByText(UPDATE_READY)).toHaveCount(0);
});

test("a dismissed update is shown after remount and Reload works after another tab activates it", async ({
  context,
  page,
}) => {
  const other = await context.newPage();
  await other.goto(page.url());
  await expect(other.locator(".cm-content")).toBeVisible();
  await stageUpdate(page);
  await expect(notifications(page).getByText(UPDATE_READY)).toBeVisible();
  await notifications(page).getByText(UPDATE_READY).hover();
  await notifications(page).locator('button[aria-label="Close"]').click();
  await expect(notifications(page).getByText(UPDATE_READY)).toBeHidden();
  await page.reload();
  await expect(notifications(page).getByText(UPDATE_READY)).toBeVisible();

  await expect(notifications(other).getByText(UPDATE_READY)).toBeVisible();
  await Promise.all([other.waitForEvent("load"), reloadButton(other).click()]);
  await expect
    .poll(() => page.evaluate(() => navigator.serviceWorker.controller?.scriptURL))
    .toContain("?update=2");

  const title = page.getByLabel("Sheet title");
  await title.fill("Pending when the other tab updated");
  await Promise.all([page.waitForEvent("load"), reloadButton(page).click()]);
  await expect(title).toHaveValue("Pending when the other tab updated");

  await context.setOffline(true);
  await page.close();
  const offlinePage = await context.newPage();
  await offlinePage.goto(other.url());
  await expect(offlinePage.getByLabel("Sheet title")).toHaveValue(
    "Pending when the other tab updated",
  );
});

test("a failed flush keeps the waiting worker, unsaved Sheet, and export action", async ({
  page,
}) => {
  await stageUpdate(page);
  await expect(notifications(page).getByText(UPDATE_READY)).toBeVisible();
  await page.evaluate(() => {
    const prototype = IDBObjectStore.prototype;
    const put = Object.getOwnPropertyDescriptor(prototype, "put");
    if (put === undefined) throw new Error("IndexedDB write method is missing");
    prototype.put = function () {
      Object.defineProperty(prototype, "put", put);
      throw new Error("Write disabled for this attempt");
    };
  });

  await page.locator(".cm-content").fill("Unsaved update text");
  const reload = reloadButton(page);
  await reload.click();
  const failureToast = notifications(page)
    .locator('[role="alertdialog"]')
    .filter({ hasText: "Calcout could not save this Sheet." });
  await expect(failureToast).toBeVisible();
  const exportButton = failureToast.locator("button").filter({ hasText: /^Export Sheet$/u });
  const [download] = await Promise.all([page.waitForEvent("download"), exportButton.click()]);
  expect(await download.failure()).toBeNull();
  await expect(page.locator(".cm-content")).toHaveText("Unsaved update text");
  expect(await page.evaluate(async () => !!(await navigator.serviceWorker.ready).waiting)).toBe(
    true,
  );

  await failureToast.hover();
  await failureToast.locator('button[aria-label="Close"]').click();
  await Promise.all([page.waitForEvent("load"), reload.click()]);
  await expect(page.locator(".cm-content")).toHaveText("Unsaved update text");
});
