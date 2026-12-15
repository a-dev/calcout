import { describe, it, expect, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import { Button } from "./button";

describe("Button", () => {
  it("renders with button role", async () => {
    const screen = await page.render(<Button>Save</Button>);
    await expect.element(screen.getByRole("button", { name: "Save" })).toBeInTheDocument();
  });

  it("fires onClick when clicked", async () => {
    const onClick = vi.fn<() => void>();
    const screen = await page.render(<Button onClick={onClick}>Save</Button>);
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onClick).toHaveBeenCalledOnce();
  });

  it("renders as disabled", async () => {
    const screen = await page.render(<Button disabled>Save</Button>);
    await expect.element(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("takes focus from the keyboard and matches :focus-visible", async () => {
    const screen = await page.render(<Button>Save</Button>);
    await userEvent.tab();
    const button = screen.getByRole("button", { name: "Save" });
    await expect.element(button).toHaveFocus();
    expect(button.element().matches(":focus-visible")).toBe(true);
  });

  it("is not reachable by keyboard while disabled", async () => {
    const screen = await page.render(<Button disabled>Save</Button>);
    await userEvent.tab();
    await expect.element(screen.getByRole("button", { name: "Save" })).not.toHaveFocus();
  });
});
