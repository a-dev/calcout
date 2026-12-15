import { afterEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";

import { THEME_PREFERENCE_ATTRIBUTE, THEME_STORAGE_KEY } from "../../../shared/lib/theme";
import { ThemeToggle } from "./theme-toggle";

function preferenceOnDocument() {
  return document.documentElement.getAttribute(THEME_PREFERENCE_ATTRIBUTE);
}

afterEach(() => {
  document.documentElement.removeAttribute(THEME_PREFERENCE_ATTRIBUTE);
  document.documentElement.removeAttribute("data-theme");
  localStorage.removeItem(THEME_STORAGE_KEY);
});

describe("ThemeToggle", () => {
  it("offers all three preferences at once", async () => {
    const screen = await page.render(<ThemeToggle />);

    await expect.element(screen.getByRole("group", { name: "Theme" })).toBeInTheDocument();
    await expect.element(screen.getByRole("button", { name: "Light" })).toBeInTheDocument();
    await expect.element(screen.getByRole("button", { name: "Dark" })).toBeInTheDocument();
    await expect.element(screen.getByRole("button", { name: "System" })).toBeInTheDocument();
  });

  it("shows the stored preference as the pressed segment", async () => {
    document.documentElement.setAttribute(THEME_PREFERENCE_ATTRIBUTE, "dark");
    const screen = await page.render(<ThemeToggle />);

    await expect
      .element(screen.getByRole("button", { name: "Dark" }))
      .toHaveAttribute("aria-pressed", "true");
    await expect
      .element(screen.getByRole("button", { name: "Light" }))
      .toHaveAttribute("aria-pressed", "false");
  });

  it("applies and persists the chosen preference", async () => {
    const screen = await page.render(<ThemeToggle />);

    await userEvent.click(screen.getByRole("button", { name: "Light" }));

    await expect
      .element(screen.getByRole("button", { name: "Light" }))
      .toHaveAttribute("aria-pressed", "true");
    expect(preferenceOnDocument()).toBe("light");
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("light");
  });

  it("keeps the preference when the pressed segment is clicked again", async () => {
    const screen = await page.render(<ThemeToggle />);

    await userEvent.click(screen.getByRole("button", { name: "Dark" }));
    await userEvent.click(screen.getByRole("button", { name: "Dark" }));

    await expect
      .element(screen.getByRole("button", { name: "Dark" }))
      .toHaveAttribute("aria-pressed", "true");
    expect(preferenceOnDocument()).toBe("dark");
  });

  it("is reachable by keyboard alone", async () => {
    const screen = await page.render(<ThemeToggle />);

    await userEvent.click(screen.getByRole("button", { name: "Light" }));
    await userEvent.keyboard("{ArrowRight}{Enter}");

    await expect
      .element(screen.getByRole("button", { name: "Dark" }))
      .toHaveAttribute("aria-pressed", "true");
    expect(preferenceOnDocument()).toBe("dark");
  });
});
