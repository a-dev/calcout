import { expect, test } from "vitest";

import { createSheet, withTitle, type Sheet } from "../sheet";
import { isSortOrder, orderSheets } from "./sort-order";

function sheet(title: string, updatedAt: string): Sheet {
  return { ...withTitle(createSheet(), title), updatedAt };
}

const alpha = sheet("alpha", "2025-01-01T00:00:00.000Z");
const beta = sheet("Beta", "2025-01-03T00:00:00.000Z");
const sheet10 = sheet("Sheet 10", "2025-01-02T00:00:00.000Z");
const sheet2 = sheet("Sheet 2", "2025-01-04T00:00:00.000Z");
const all = [alpha, beta, sheet10, sheet2];
const titles = (sheets: readonly Sheet[]) => sheets.map((item) => item.title);

test("updated-desc puts the most recently edited Sheet first", () => {
  expect(titles(orderSheets(all, "updated-desc"))).toEqual([
    "Sheet 2",
    "Beta",
    "Sheet 10",
    "alpha",
  ]);
});

test("updated-asc puts the least recently edited Sheet first", () => {
  expect(titles(orderSheets(all, "updated-asc"))).toEqual(["alpha", "Sheet 10", "Beta", "Sheet 2"]);
});

test("title-asc ignores case and orders numbers naturally", () => {
  expect(titles(orderSheets(all, "title-asc"))).toEqual(["alpha", "Beta", "Sheet 2", "Sheet 10"]);
});

test("title-desc reverses title order", () => {
  expect(titles(orderSheets(all, "title-desc"))).toEqual(["Sheet 10", "Sheet 2", "Beta", "alpha"]);
});

test("equal titles fall back to the newest edit first", () => {
  const older = sheet("Same", "2025-01-01T00:00:00.000Z");
  const newer = sheet("same", "2025-01-02T00:00:00.000Z");
  for (const order of ["title-asc", "title-desc"] as const) {
    expect(orderSheets([older, newer], order)).toEqual([newer, older]);
  }
});

test("isSortOrder accepts only known orders", () => {
  expect(isSortOrder("title-asc")).toBe(true);
  expect(isSortOrder("newest")).toBe(false);
  expect(isSortOrder(null)).toBe(false);
});
