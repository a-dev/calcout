import { expect, test, type Page } from "@playwright/test";

test.use({ permissions: ["clipboard-read", "clipboard-write"] });

test("a copied link imports only on request and duplicate-title Sheets stay independent", async ({
  browser,
  page,
}) => {
  await page.goto("/calcout/");
  await page.getByRole("button", { name: "New Sheet" }).click();
  await page.getByLabel("Sheet title").fill("Trip planning");
  await page.locator(".cm-content").click();
  await page.keyboard.type("2 + 2");
  await page.getByRole("button", { name: "Share", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Share sheet" });
  await dialog.getByRole("button", { name: "Copy link" }).click();
  await expect(dialog.getByRole("status")).toHaveText("Link copied");
  const link = await page.evaluate(() => navigator.clipboard.readText());

  const receiver = await browser.newPage();
  await receiver.goto(link);
  const importDialog = receiver.getByRole("dialog", { name: "Import Sheet ‘Trip planning’" });
  await expect(importDialog).toBeVisible();
  await expect(receiver.getByLabel("Sheet title")).toHaveAttribute("placeholder", "Untitled");
  const importButton = importDialog.getByRole("button", { name: "Import" });
  await importButton.evaluate((button: HTMLButtonElement) => {
    button.click();
    button.click();
  });
  await expect(receiver.getByLabel("Sheet title")).toHaveValue("Trip planning");
  await expect(receiver.locator(".cm-content")).toContainText("2 + 2");
  await expect(receiver.getByRole("listitem").filter({ hasText: "Trip planning" })).toHaveCount(1);
  await receiver.getByLabel("Sheet title").fill("Receiver");
  await expect(page.getByLabel("Sheet title")).toHaveValue("Trip planning");
  await receiver.close();
});

test("clipboard rejection is announced and a later copy can succeed", async ({ page }) => {
  await page.goto("/calcout/");
  await page.getByRole("button", { name: "New Sheet" }).click();
  await page.getByRole("button", { name: "Share", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Share sheet" });
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async () => Promise.reject(new Error("clipboard denied")) },
    });
  });
  await dialog.getByRole("button", { name: "Copy link" }).click();
  await expect(dialog.getByRole("alert")).toHaveText("Couldn’t copy the link. Try again.");

  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async () => Promise.resolve() },
    });
  });
  await dialog.getByRole("button", { name: "Copy link" }).click();
  await expect(dialog.getByRole("status")).toHaveText("Link copied");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

test("protected sharing enforces the password minimum and permits retry", async ({
  browser,
  page,
}) => {
  await page.goto("/calcout/");
  await page.getByRole("button", { name: "New Sheet" }).click();
  await page.getByLabel("Sheet title").fill("Protected");
  await page.getByRole("button", { name: "Share", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Share sheet" });
  await dialog.getByLabel("Share sheet securely").check();
  const password = dialog.getByLabel("Password", { exact: true });
  const copy = dialog.getByRole("button", { name: "Copy link" });
  await checkPasswordFocus(page);
  await expect(dialog.getByText("0 characters", { exact: true })).toBeVisible();
  await password.fill("🧮");
  await expect(dialog.getByText("1 character", { exact: true })).toBeVisible();
  await password.fill("short");
  await dialog.getByRole("button", { name: "Show password" }).click();
  await expect(dialog.locator("textarea")).toBeVisible();
  await expect(password).toHaveValue("short");
  await dialog.getByRole("button", { name: "Hide password" }).click();
  await expect(password).toHaveCSS("-webkit-text-security", "disc");
  await expect(copy).toBeDisabled();
  for (const [length, state] of [
    [14, "short"],
    [15, "minimum"],
    [19, "minimum"],
    [20, "long"],
  ] as const) {
    await password.fill("🧮".repeat(length));
    await expect(dialog.getByText(`${length} characters`, { exact: true })).toHaveAttribute(
      "data-length",
      state,
    );
  }
  const secret = "🧮".repeat(15);
  await password.fill(secret);
  await expect(dialog.getByText("15 characters", { exact: true })).toBeVisible();
  await copy.click();
  await expect(dialog.getByRole("status")).toHaveText("Link copied");
  const link = await page.evaluate(() => navigator.clipboard.readText());

  const receiver = await browser.newPage();
  await receiver.goto(link);
  const importDialog = receiver.getByRole("dialog", { name: "Import Sheet" });
  const importPassword = importDialog.getByLabel("Password", { exact: true });
  await expect(importPassword).toBeFocused();
  await checkPasswordFocus(receiver);
  await importPassword.fill("incorrect password");
  await importDialog.getByRole("button", { name: "Show password" }).click();
  await expect(importPassword).toHaveCSS("-webkit-text-security", "none");
  await expect(importPassword).toHaveValue("incorrect password");
  await importDialog.getByRole("button", { name: "Hide password" }).click();
  await expect(importPassword).toHaveCSS("-webkit-text-security", "disc");
  await importDialog.getByRole("button", { name: "Import" }).click();
  await expect(importDialog.getByRole("alert")).toContainText("didn’t unlock");
  await expect(importPassword).toBeFocused();
  await importPassword.fill(secret);
  await importPassword.press("Enter");
  await expect(receiver.getByLabel("Sheet title")).toHaveValue("Protected");
  await receiver.close();
});

test("a failed import transaction leaves the link available for retry", async ({
  browser,
  page,
}) => {
  await page.goto("/calcout/");
  await page.getByRole("button", { name: "New Sheet" }).click();
  await page.getByLabel("Sheet title").fill("Retry me");
  await page.getByRole("button", { name: "Share", exact: true }).click();
  const shareDialog = page.getByRole("dialog", { name: "Share sheet" });
  await shareDialog.getByRole("button", { name: "Copy link" }).click();
  const link = await page.evaluate(() => navigator.clipboard.readText());

  const receiver = await browser.newPage();
  await receiver.goto(link);
  const importDialog = receiver.getByRole("dialog", { name: "Import Sheet ‘Retry me’" });
  await importDialog.waitFor();
  await receiver.evaluate(() => {
    const original = Object.getOwnPropertyDescriptor(IDBObjectStore.prototype, "put");
    if (!original) throw new Error("IndexedDB put descriptor is unavailable");
    Object.defineProperty(globalThis, "restoreIndexedDbPut", {
      configurable: true,
      value: () => Object.defineProperty(IDBObjectStore.prototype, "put", original),
    });
    IDBObjectStore.prototype.put = function (value, key) {
      if (
        typeof value === "object" &&
        value !== null &&
        "title" in value &&
        value.title === "Retry me"
      )
        throw new DOMException("Write blocked for verification", "QuotaExceededError");
      return Reflect.apply(original.value, this, [value, key]);
    };
  });

  await importDialog.getByRole("button", { name: "Import" }).click();
  await expect(importDialog.getByRole("alert")).toHaveText(
    "Couldn’t save this Sheet. Try importing again.",
  );
  await receiver.evaluate(() =>
    Reflect.apply(Reflect.get(globalThis, "restoreIndexedDbPut"), globalThis, []),
  );
  await importDialog.getByRole("button", { name: "Import" }).click();
  await expect(receiver.getByLabel("Sheet title")).toHaveValue("Retry me");
  await receiver.reload();
  await expect(receiver.getByLabel("Sheet title")).toHaveValue("Retry me");
  await receiver.close();
});

test("Share stays visible on a phone and regains focus after dismissal", async ({ page }) => {
  await page.goto("/calcout/");
  await page.getByRole("button", { name: "New Sheet" }).click();
  await page.getByLabel("Sheet title").fill("A long title for a shared household budget");
  await page.setViewportSize({ width: 320, height: 640 });
  const share = page.getByRole("button", { name: "Share", exact: true });
  await expect(share).toBeInViewport({ ratio: 1 });
  await share.click();
  await expect(page.getByText("Anyone with the link can read this Sheet.")).toBeVisible();
  const dialog = page.getByRole("dialog");
  const copy = dialog.getByRole("button", { name: "Copy link" });
  await copy.click();
  const feedback = dialog.getByRole("status");
  await expect(feedback).toHaveText("Link copied");
  await expect(copy).toBeInViewport({ ratio: 1 });
  const bounds = await feedback.evaluate((message) => {
    const close = message.previousElementSibling!.getBoundingClientRect();
    const label = message.getBoundingClientRect();
    const button = message.nextElementSibling!.getBoundingClientRect();
    return (
      close.right <= label.left &&
      label.right <= button.left &&
      label.top < button.bottom &&
      label.bottom > button.top
    );
  });
  expect(bounds).toBe(true);
  await page.getByLabel("Share sheet securely").check();
  await checkPasswordFocus(page, "20px");
  await page.keyboard.press("Escape");
  await expect(share).toBeFocused();
});

async function checkPasswordFocus(page: Page, fontSize = "18px") {
  const field = page.getByLabel("Password", { exact: true });
  await field.focus();
  await expect(field).toHaveCSS("font-size", fontSize);
  await expect(field).toHaveAttribute("rows", "2");
  await expect(field).toHaveCSS("resize", "none");
  await expect(field).toHaveCSS("-webkit-text-security", "disc");
  const height = () => field.evaluate((el) => el.clientHeight);
  const initial = await height();
  await field.fill("long password ".repeat(20));
  await expect.poll(height).toBeGreaterThan(initial);
  await field.clear();
  await expect.poll(height).toBe(initial);
  await expect(field).toBeInViewport({ ratio: 1 });
  const ring = await field.evaluate((input) => {
    const style = getComputedStyle(input);
    return {
      width: parseFloat(style.outlineWidth),
      offset: parseFloat(style.outlineOffset),
    };
  });
  expect(ring.width).toBeGreaterThan(0);
  expect(ring.width + ring.offset).toBeLessThanOrEqual(0);
}

test("Generate downloads the dictionary on demand and reuses it offline", async ({
  page,
  context,
}) => {
  const requests: string[] = [];
  context.on("request", (request) => {
    if (request.url().endsWith("/eff-large-2016.txt")) requests.push(request.url());
  });
  await page.goto("/calcout/");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  const share = page.getByRole("button", { name: "Share", exact: true });
  const secure = page.getByLabel("Share sheet securely");
  const field = page.getByLabel("Password", { exact: true });
  const generate = page.getByRole("button", { name: "Generate", exact: true });
  const dialog = page.getByRole("dialog", { name: "Share sheet" });
  await share.click();
  await secure.check();
  expect(requests).toHaveLength(0);
  await context.setOffline(true);
  await field.fill("keep my own password");
  await generate.click();
  await expect(dialog.getByRole("alert")).toContainText("Couldn’t generate");
  await expect(field).toHaveValue("keep my own password");
  await context.setOffline(false);
  await generate.click();
  await expect(dialog.getByText("Password generated", { exact: true })).toBeVisible();
  const phrase = await field.inputValue();
  expect(phrase.split(" ")).toHaveLength(7);
  await expect(field).toHaveCSS("-webkit-text-security", "none");
  await expect(dialog.getByRole("button", { name: "Hide password" })).toBeVisible();
  await page.getByRole("button", { name: "Copy password" }).click();
  await expect(dialog.getByText("Password copied", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(phrase);
  await page.getByRole("button", { name: "Copy link" }).click();
  await expect(dialog.getByRole("status")).toHaveText("Link copied");
  const link = await page.evaluate(() => navigator.clipboard.readText());
  await context.setOffline(true);
  await page.reload();
  await share.click();
  await secure.check();
  await expect(field).toHaveValue("");
  await generate.click();
  await expect(dialog.getByText("Password generated", { exact: true })).toBeVisible();
  expect(await field.inputValue()).not.toBe(phrase);
  await page.keyboard.press("Escape");
  await page.goto(link);
  const prompt = page.getByRole("dialog", { name: "Import Sheet" });
  await prompt.getByLabel("Password", { exact: true }).fill(phrase);
  await prompt.getByRole("button", { name: "Import" }).click();
  await expect(prompt).toBeHidden();
});
