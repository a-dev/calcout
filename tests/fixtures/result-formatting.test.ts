import { expect, test, vi } from "vitest";

import { evaluateSheet } from "../../src/shared/engine";
import { math } from "../../src/shared/engine/math";

test("near-zero Results snap to zero and keep two decimal places in Money Mode", () => {
  const source = "1e-65 + 0\n@1 * 1e65";
  expect(evaluateSheet(source).results).toEqual(["0", "1"]);
  expect(evaluateSheet(source, { moneyMode: true }).results).toEqual(["0.00", "1.00"]);
});

test("extreme exponents stay compact without losing significant digits", () => {
  const large = "1.234567890123456789e+5000";
  const source = `${large} + 0\n1e-5000 + 0\n@1 * @2`;
  const money = evaluateSheet(source, { moneyMode: true });
  expect(money.results).toEqual([large, "0.00", "1.23"]);
  expect(money.fullPrecisionResults).toEqual([large, "1e-5000", "1.234567890123456789"]);
  expect(evaluateSheet(source).fullPrecisionResults).toEqual(money.fullPrecisionResults);
});

test("a formatting failure keeps later Line references aligned", () => {
  const format = vi.spyOn(math, "format").mockImplementationOnce(() => {
    throw new RangeError("Formatting failed");
  });
  try {
    const sheet = evaluateSheet("1 / 3\n2 + 3\n@2 + 1");
    expect(sheet.results).toEqual([null, "5", "6"]);
    expect(sheet.fullPrecisionResults).toEqual([null, "5", "6"]);
  } finally {
    format.mockRestore();
  }
});

test("a failure without an Error message reports a generic Line diagnostic", () => {
  const format = vi.spyOn(math, "format").mockImplementationOnce(() => {
    throw "Formatting failed";
  });
  try {
    expect(evaluateSheet("1 / 3").diagnostics).toEqual([
      { message: "Could not evaluate line", line: 0 },
    ]);
  } finally {
    format.mockRestore();
  }
});
