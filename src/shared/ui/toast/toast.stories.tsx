import { useEffect } from "react";

import type { Meta, StoryObj } from "@storybook/react-vite";

import { resetToasts, showToast, type ToastOptions } from "./toast-manager";
import { ToastRegion } from "./toast-region";

type Raise = { placement: "fixed" | "inline"; toasts: (ToastOptions & { message: string })[] };

function Raised({ placement, toasts }: Raise) {
  useEffect(() => {
    resetToasts();
    for (const { message, ...options } of toasts) showToast(message, options);
    return () => resetToasts();
  }, [toasts]);
  return <ToastRegion placement={placement} />;
}

const meta = {
  title: "UI / Toast",
  component: Raised,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof Raised>;

export default meta;
type Story = StoryObj<typeof meta>;

export const FixedMedium: Story = {
  name: "Fixed — m",
  args: {
    placement: "fixed",
    toasts: [{ message: "Exported Sheet.", timeout: 5000 }],
  },
};

export const FixedSmall: Story = {
  name: "Fixed — s (the copy confirmation)",
  args: {
    placement: "fixed",
    toasts: [{ message: "1,234.57 copied", size: "s", timeout: 2000 }],
  },
};

export const FixedError: Story = {
  name: "Fixed — m, high priority",
  args: {
    placement: "fixed",
    toasts: [{ message: "Calcout could not copy this Result to the clipboard.", priority: "high" }],
  },
};

export const FixedStack: Story = {
  name: "Fixed — a stack of three",
  args: {
    placement: "fixed",
    toasts: [
      { message: "Exported Sheet.", timeout: 0 },
      { message: "Imported 2 Sheets.", timeout: 0 },
      { message: "1,234.57 copied", size: "s", timeout: 0 },
    ],
  },
};

export const FixedOverLimit: Story = {
  name: "Fixed — one past the limit",
  args: {
    placement: "fixed",
    toasts: [
      { message: "Exported Sheet.", timeout: 0 },
      { message: "Imported 2 Sheets.", timeout: 0 },
      { message: "Another tab changed this Sheet.", timeout: 0 },
      { message: "1,234.57 copied", size: "s", timeout: 0 },
    ],
  },
};

export const InlineWithAction: Story = {
  name: "Inline — action, expiring",
  args: {
    placement: "inline",
    toasts: [
      {
        message:
          "Some browsers are more likely to grant persistent storage after you install Calcout.",
        placement: "inline",
        action: { label: "Install Calcout", run: () => undefined },
      },
    ],
  },
};

export const InlinePersistent: Story = {
  name: "Inline — unresolved, no ring",
  args: {
    placement: "inline",
    toasts: [
      {
        message: "Calcout could not save this Sheet. It remains in memory in this tab.",
        placement: "inline",
        timeout: 0,
        priority: "high",
        action: { label: "Export Sheet", run: () => undefined },
      },
    ],
  },
};

export const InlineUndismissible: Story = {
  name: "Inline — the update alert that cannot be waved away",
  args: {
    placement: "inline",
    toasts: [
      {
        message: "This tab is out of date and cannot read every Sheet in your Library.",
        placement: "inline",
        timeout: 0,
        priority: "high",
        dismissible: false,
        action: { label: "Reload", run: () => undefined },
      },
    ],
  },
};
