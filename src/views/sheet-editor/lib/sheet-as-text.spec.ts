import { describe, expect, it } from "vitest";

import { createLine } from "@/entities/sheet";

import { sheetAsText } from "./sheet-as-text";

const lines = (...texts: string[]) => texts.map(createLine);

describe("sheetAsText", () => {
  it("appends displayed Results and keeps other Lines as typed", () => {
    expect(sheetAsText(lines("Groceries", "x = 5", "", "x * 2", "1 +"))).toBe(
      "Groceries\nx = 5\n\nx * 2 = 10\n1 +",
    );
  });

  it("uses Money Mode for the Results", () => {
    expect(sheetAsText(lines("10 / 4"), { moneyMode: true })).toBe("10 / 4 = 2.50");
  });

  it("does not repeat a Result the Line already ends with", () => {
    expect(sheetAsText(lines("2 + 2 = 9", "Rent = 3 * 400"))).toBe(
      "2 + 2 = 9\nRent = 3 * 400 = 1200",
    );
  });
});
