import { afterEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import { resetToasts, showToast } from "./toast-manager";
import { ToastRegion } from "./toast-region";

afterEach(() => resetToasts());

/** Base UI hides the close control from the accessibility tree until hover or focus. These tests read the DOM and not the role. */
function closeControls(): NodeListOf<Element> {
  return document.querySelectorAll('button[aria-label="Close"]');
}

test("the close control dismisses an m toast", async () => {
  await page.render(<ToastRegion placement="fixed" />);
  showToast("Exported Sheet.", { timeout: 0 });

  const message = page.getByText("Exported Sheet.");
  await expect.element(message).toBeInTheDocument();

  await userEvent.hover(message);
  await userEvent.click(page.getByRole("button", { name: "Close" }));

  await expect.element(message).not.toBeInTheDocument();
});

test("an action button runs its callback", async () => {
  const run = vi.fn<() => void>();
  await page.render(<ToastRegion placement="inline" />);
  showToast("Update ready.", {
    placement: "inline",
    timeout: 0,
    action: { label: "Reload", run },
  });

  await userEvent.click(page.getByRole("button", { name: "Reload" }));

  expect(run).toHaveBeenCalled();
});

test("an inline Toast exposes both save recovery actions", async () => {
  const retry = vi.fn<() => void>();
  const exportSheet = vi.fn<() => void>();
  await page.render(<ToastRegion placement="inline" />);
  showToast("Calcout could not save this Sheet.", {
    placement: "inline",
    timeout: 0,
    action: { label: "Retry", run: retry },
    secondaryAction: { label: "Export Sheet", run: exportSheet },
  });

  await userEvent.click(page.getByRole("button", { name: "Export Sheet" }));
  await userEvent.click(page.getByRole("button", { name: "Retry" }));

  expect(exportSheet).toHaveBeenCalledOnce();
  expect(retry).toHaveBeenCalledOnce();
});

test("an undismissible toast renders no close control at all", async () => {
  await page.render(<ToastRegion placement="inline" />);
  showToast("This tab is out of date.", {
    placement: "inline",
    timeout: 0,
    dismissible: false,
    priority: "high",
    action: { label: "Reload", run: () => undefined },
  });

  // Base UI shows a high-priority message twice and hides the subtree until the viewport gets focus. This test reads the rendered toast.
  await expect.element(page.getByText("This tab is out of date.").first()).toBeInTheDocument();
  const toast = document.querySelector('[role="alertdialog"]');
  const buttons = toast?.querySelectorAll("button") ?? [];

  expect(closeControls()).toHaveLength(0);
  expect(buttons).toHaveLength(1);
  expect(buttons[0]?.textContent).toBe("Reload");
});

test("an s toast is a bubble: no close control and no action", async () => {
  await page.render(<ToastRegion placement="fixed" />);
  showToast("4 copied", { size: "s", timeout: 0 });

  await expect.element(page.getByText("4 copied")).toBeInTheDocument();
  expect(closeControls()).toHaveLength(0);
  expect(document.querySelectorAll("button")).toHaveLength(0);
});

test("a high-priority message is announced urgently", async () => {
  await page.render(<ToastRegion placement="inline" />);
  showToast("Calcout could not save this Sheet.", {
    placement: "inline",
    timeout: 0,
    priority: "high",
  });

  const alert = page.getByRole("alert");
  await expect.element(alert).toBeInTheDocument();
  expect(alert.element().textContent).toContain("Calcout could not save this Sheet.");
});

test("a low-priority message is announced politely, through the live region", async () => {
  const screen = await page.render(<ToastRegion placement="inline" />);
  showToast("Exported Sheet.", { placement: "inline", timeout: 0 });

  await expect.element(page.getByText("Exported Sheet.")).toBeInTheDocument();
  const viewport = screen.container.querySelector('[aria-live="polite"]');
  expect(viewport?.textContent).toContain("Exported Sheet.");
});

test("a repeated id refreshes one toast rather than stacking a second", async () => {
  await page.render(<ToastRegion placement="fixed" />);
  showToast("4 copied", { size: "s", timeout: 0, id: "result-copied" });
  await expect.element(page.getByText("4 copied")).toBeInTheDocument();

  showToast("8 copied", { size: "s", timeout: 0, id: "result-copied" });
  await expect.element(page.getByText("8 copied")).toBeInTheDocument();

  await expect.element(page.getByText("4 copied")).not.toBeInTheDocument();
  expect(document.querySelectorAll('[role="dialog"], [role="alertdialog"]')).toHaveLength(1);
});

test("the inline region occupies no layout box while it is empty", async () => {
  const screen = await page.render(<ToastRegion placement="inline" />);
  const viewport = screen.container.querySelector('[aria-live="polite"]');

  expect(viewport).not.toBeNull();
  expect(viewport?.getBoundingClientRect().height).toBe(0);

  showToast("Update ready.", { placement: "inline", timeout: 0 });
  await expect.element(page.getByText("Update ready.")).toBeInTheDocument();
  expect(viewport?.getBoundingClientRect().height).toBeGreaterThan(0);
});
