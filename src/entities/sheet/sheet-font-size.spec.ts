import { describe, expect, it } from "vitest";

import { clampSheetFontSize, sheetFontSize } from "./sheet";

const display = { moneyMode: false };

describe("Sheet font size", () => {
  it("defaults to 18 px", () => {
    expect(sheetFontSize(display)).toBe(18);
  });

  it("keeps the size between 9 and 32 px", () => {
    expect(clampSheetFontSize(8)).toBe(9);
    expect(clampSheetFontSize(33)).toBe(32);
    expect(clampSheetFontSize(20)).toBe(20);
    expect(sheetFontSize({ ...display, fontSize: 100 })).toBe(32);
  });

  it("falls back to the default for a non-finite size", () => {
    expect(clampSheetFontSize(Number.NaN)).toBe(18);
  });
});
