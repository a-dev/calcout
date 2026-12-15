import { readFileSync } from "node:fs";

import { describe, expect, test } from "vitest";

import {
  clearCompiledLineCache,
  evaluateSheet,
  evaluateSheetIncrementally,
  parseLine,
  semanticTokens,
  type SemanticToken,
} from "../../src/shared/engine";
import { aggregateFixtures } from "./rules/aggregates";
import { arithmeticFixtures } from "./rules/arithmetic";
import { bindingsAndFunctionsFixtures } from "./rules/bindings-and-functions";
import { builtinFixtures } from "./rules/builtins";
import { displayFixtures } from "./rules/display";
import { percentageFixtures } from "./rules/percentages";
import { proseToleranceFixtures } from "./rules/prose-tolerance";
import type { EvaluationFixture } from "./rules/types";

const fixtures: EvaluationFixture[] = [
  ...arithmeticFixtures,
  ...percentageFixtures,
  ...bindingsAndFunctionsFixtures,
  ...displayFixtures,
  ...builtinFixtures,
  ...proseToleranceFixtures,
  ...aggregateFixtures,
  {
    name: "Label Lines bind and Aggregate Lines use unformatted values",
    source: "Rent: 1200\nTax: Rent * 8.25%\n\ntotal\n# ignored\nOther: 10\ntotal",
    expected: { results: [null, "99", null, "1299", null, null, "10"] },
  },
  {
    name: "colon hazards stay prose rather than bindings",
    source:
      "Meeting at 14:45\n14:45\n3:2 ratio\nhttps://example.com\nTODO: buy milk\nNote: 5\nNote + 1",
    expected: { results: [null, null, null, null, null, null, "6"] },
  },
  {
    name: "prose islands and operator words compute the widest trailing expression",
    source: "Bought 3 apples\n3 coffees at 4.50\n20% of 80\nflight 447 at gate 12\n# TODO: 3",
    expected: { results: [null, "13.5", "16", "5364", null] },
  },
  {
    name: "sample Sheet is a golden language fixture",
    source:
      "Trip planning\nHotel: 120\nNights = 3\nHotel * Nights\nTax: Hotel * Nights * 8.25%\n\nSubtotal: total\nSubtotal + Tax\n# old estimate 999\ntotal",
    expected: { results: [null, null, null, "360", "29.7", null, "512.7", "542.4", null, null] },
  },
  {
    name: "a Definition can name a bare aggregate like a Label Line",
    source:
      "Hotel: 120\nNights = 3\nHotel * Nights\nTax: Hotel * Nights * 8.25%\n\nSubtotal = total\nSubtotal + Tax\nvar1 = total\nvar1 + 10\ntotal",
    expected: {
      results: [null, null, "360", "29.7", null, "512.7", "542.4", "542.4", "552.4", "552.4"],
    },
  },
  {
    name: "a bare number is quiet but counts in the Aggregate run",
    source: "10 + 20\n30\nsum\n5\naverage\ncount",
    expected: { results: ["30", null, "60", null, "5", null] },
  },
  {
    name: "a Definition refuses an aggregate inside an expression",
    source: "1 + 1\nx = total * 2",
    expected: {
      results: ["2", null],
      diagnostics: [{ message: "Unknown name: total", line: 1, kind: "unknown-name" }],
    },
  },
];

describe("evaluateSheet", () => {
  test.each(fixtures)("$name", ({ source, displaySettings, expected }) => {
    const evaluation = evaluateSheet(source, displaySettings);
    expect(evaluation.results).toEqual(expected.results);
    expect(evaluation.diagnostics).toEqual(expected.diagnostics ?? []);
  });

  test("never throws for adversarial input, nested expressions, or incomplete functions", () => {
    const deepNesting = `${"(".repeat(48)}1${")".repeat(48)}`;
    for (const source of [
      "(",
      "2 ** 3",
      "hello",
      "2 + #",
      "((((-1",
      "1..2",
      deepNesting,
      "f(x) = x + 1\nf(2)",
      "f(x) = g(x)\ng(x) = f(x)",
      "f(x, = x",
      "مرحبا ٣ + ٢",
      "שלום 3 coffees at 4.50",
      "😀 # : @ ()",
      `${"word ".repeat(5_000)} 3 +`,
      "TODO: # : : : 3",
      "((((((3 + ))))))",
    ]) {
      expect(() => evaluateSheet(source)).not.toThrow();
    }
  });

  test("is deterministic despite cache invalidation", () => {
    const source = "0.1 + 0.2\n2 ^ 3 ^ 2\n3 coffees at 4.50\nRent: 1200\n\ntotal";
    const first = evaluateSheet(source);
    clearCompiledLineCache();
    expect(evaluateSheet(source)).toEqual(first);
  });

  test("half-typed prose never changes neighbouring Results or throws", () => {
    const complete = "Dinner: 3 coffees at 4.50";
    for (let length = 0; length <= complete.length; length += 1) {
      const source = `before = 2\n${complete.slice(0, length)}\nbefore + 1`;
      expect(() => evaluateSheet(source)).not.toThrow();
      expect(evaluateSheet(source).results.at(-1)).toBe("3");
    }
  });

  test("semantic tokens keep accepted costs and mathematical names visible", () => {
    expect(semanticTokens("Rent: 3 coffees at 4.50")).toEqual([
      { from: 0, to: 4, kind: "label" },
      { from: 4, to: 5, kind: "labelSeparator" },
      { from: 6, to: 7, kind: "number" },
      { from: 8, to: 15, kind: "islandProse" },
      { from: 16, to: 18, kind: "operatorWord" },
      { from: 19, to: 23, kind: "number" },
    ]);
    expect(semanticTokens("missing + 1")).toContainEqual({
      from: 0,
      to: 7,
      kind: "variableReference",
    });
    expect(semanticTokens("Meeting at 14:45")).toContainEqual({ from: 8, to: 10, kind: "prose" });
    expect(semanticTokens("the mod is broken")).toContainEqual({ from: 4, to: 7, kind: "prose" });
    expect(semanticTokens("mod(10, 3)")).toContainEqual({ from: 0, to: 3, kind: "functionCall" });
  });

  test("nested labels keep raw spans and bind the outer name", () => {
    const source = "Outer: Inner: 2 DiViDeD By 4";
    expect(evaluateSheet(`${source}\nOuter + 1\nInner + 1`).results).toEqual(["0.5", "1.5", null]);
    expect(semanticTokens(source)).toEqual([
      { from: 0, to: 5, kind: "label" },
      { from: 5, to: 6, kind: "labelSeparator" },
      { from: 7, to: 12, kind: "label" },
      { from: 12, to: 13, kind: "labelSeparator" },
      { from: 14, to: 15, kind: "number" },
      { from: 16, to: 23, kind: "operatorWord" },
      { from: 24, to: 26, kind: "operatorWord" },
      { from: 27, to: 28, kind: "number" },
    ]);
  });

  test("label prefixes stay highlighted while the body is blank", () => {
    for (const source of ["Note: ", "Note:  ", "Note:\t "]) {
      expect(evaluateSheet(source).results).toEqual([null]);
      expect(semanticTokens(source)).toEqual([
        { from: 0, to: 4, kind: "label" },
        { from: 4, to: 5, kind: "labelSeparator" },
      ]);
    }
    expect(parseLine("Note: ")).toMatchObject({ kind: "expression", statement: null });
    expect(parseLine("Note:  ")).toMatchObject({ kind: "label", statement: null });
  });

  test("word operators preserve prose and Variable spans", () => {
    expect(evaluateSheet("left = 3\nright = 4\nleft plus right\nMeeting at noon").results).toEqual([
      null,
      null,
      "7",
      null,
    ]);
    expect(semanticTokens("Meeting at noon")).toContainEqual({ from: 8, to: 10, kind: "prose" });
    expect(semanticTokens("left plus right")).toEqual([
      { from: 0, to: 4, kind: "variableReference" },
      { from: 5, to: 9, kind: "prose" },
      { from: 10, to: 15, kind: "variableReference" },
    ]);
    expect(semanticTokens("éplus 2")).toEqual([
      { from: 0, to: 5, kind: "prose" },
      { from: 6, to: 7, kind: "number" },
    ]);
  });

  test("semantic tokens describe a Line the way §4 reads it, not the way it is shaped", () => {
    expect(semanticTokens("total = 5")).toEqual([
      { from: 0, to: 5, kind: "aggregate" },
      { from: 6, to: 7, kind: "equalsResult" },
      { from: 8, to: 9, kind: "number" },
    ]);
    expect(semanticTokens("var1 = total")).toEqual([
      { from: 0, to: 4, kind: "variableDefinition" },
      { from: 5, to: 6, kind: "equalsBinding" },
      { from: 7, to: 12, kind: "aggregate" },
    ]);
    expect(semanticTokens("Subtotal: total")).toEqual([
      { from: 0, to: 8, kind: "label" },
      { from: 8, to: 9, kind: "labelSeparator" },
      { from: 10, to: 15, kind: "aggregate" },
    ]);
    expect(semanticTokens("14:45")).toEqual([
      { from: 0, to: 2, kind: "number" },
      { from: 2, to: 3, kind: "colon" },
      { from: 3, to: 5, kind: "number" },
    ]);
    expect(semanticTokens("Rent: 1200")).toEqual([
      { from: 0, to: 4, kind: "label" },
      { from: 4, to: 5, kind: "labelSeparator" },
      { from: 6, to: 10, kind: "number" },
    ]);
    expect(semanticTokens("max(2, 3)")).toEqual([
      { from: 0, to: 3, kind: "functionCall" },
      { from: 3, to: 4, kind: "paren" },
      { from: 4, to: 5, kind: "number" },
      { from: 5, to: 6, kind: "comma" },
      { from: 7, to: 8, kind: "number" },
      { from: 8, to: 9, kind: "paren" },
    ]);
    expect(semanticTokens("20% of 80")).toEqual([
      { from: 0, to: 2, kind: "number" },
      { from: 2, to: 3, kind: "percent" },
      { from: 4, to: 6, kind: "operatorWord" },
      { from: 7, to: 9, kind: "number" },
    ]);
    expect(semanticTokens("cost $100 today")).toContainEqual({ from: 5, to: 6, kind: "unknown" });
    expect(semanticTokens("# note 5")).toEqual([{ from: 0, to: 8, kind: "silenced" }]);
    expect(semanticTokens("2 +")).toEqual([
      { from: 0, to: 1, kind: "invalid" },
      { from: 2, to: 3, kind: "operator" },
    ]);
    expect(semanticTokens("")).toEqual([]);
  });

  describe("a Line keeps the layout of finished text while the user types the rest", () => {
    const LAYOUT: Partial<Record<SemanticToken["kind"], string>> = {
      lineReference: "medium",
      variableDefinition: "semibold",
      functionDefinition: "semibold italic",
      parameter: "italic",
      label: "semibold",
      equalsResult: "spaced semibold",
      aggregate: "small caps",
      operator: "spaced",
      silenced: "italic",
    };
    const layoutOf = (source: string) => {
      const layout = Array.from(source, () => "plain");
      for (const token of semanticTokens(source))
        layout.fill(LAYOUT[token.kind] ?? "plain", token.from, token.to);
      return layout;
    };
    test.each([
      ["operators", "", "@9 - @10 + @6 * @2 - 5"],
      ["operators inside open parens", "", "2 * (3 + 4)"],
      ["Line References", "", "@1 + @2 * @3"],
      ["a Label", "", "total: 5 + 3"],
      ["a Variable Definition", "price =", "price = 100 * 2"],
      ["a Variable Definition read from a Line Reference", "x =", "x = @1 + 2"],
      ["a Variable Definition after a Label", "rent: x =", "rent: x = 5 * 2"],
      ["a Function Definition", "f(x) =", "f(x) = x * 2"],
      ["a Function Definition with two Parameters", "g(x, y) =", "g(x, y) = (x + y) / 2"],
      ["a forced result", "", "2 + 3 = 5"],
      ["a forced result on an Aggregate", "", "total = 5 + 3"],
    ])("%s", (_, start, completed) => {
      const final = layoutOf(completed);
      for (let length = start.length; length < completed.length; length += 1) {
        const typed = completed.slice(0, length);
        const finished = Math.max(0, typed.lastIndexOf(" "));
        expect({ typed, layout: layoutOf(typed).slice(0, finished) }).toEqual({
          typed,
          layout: final.slice(0, finished),
        });
      }
    });

    test("an unparsable Line keeps the error color on everything without a layout role", () => {
      expect(semanticTokens("2 * (3 +")).toEqual([
        { from: 0, to: 1, kind: "invalid" },
        { from: 2, to: 3, kind: "operator" },
        { from: 4, to: 5, kind: "invalid" },
        { from: 5, to: 6, kind: "invalid" },
        { from: 7, to: 8, kind: "operator" },
      ]);
      expect(semanticTokens("@1 + =")).toEqual([
        { from: 0, to: 2, kind: "lineReference" },
        { from: 3, to: 4, kind: "operator" },
        { from: 5, to: 6, kind: "equalsResult" },
      ]);
    });

    test("a head that only looks like a definition stays a call or prose", () => {
      expect(semanticTokens("f(2) + 3")[0]).toEqual({ from: 0, to: 1, kind: "functionCall" });
      expect(semanticTokens("f(x, 2) = 3 +")[0]?.kind).not.toBe("functionDefinition");
      expect(semanticTokens("f(x y) = 3 +")[0]?.kind).not.toBe("functionDefinition");
      expect(semanticTokens("5 = 3 +")[0]?.kind).not.toBe("variableDefinition");
      expect(semanticTokens("x + 3 = 4 +")[0]?.kind).not.toBe("variableDefinition");
    });
  });

  test("semantic tokens tell a span's role from its shape, which only the tree knows", () => {
    expect(semanticTokens("x = 5")).toEqual([
      { from: 0, to: 1, kind: "variableDefinition" },
      { from: 2, to: 3, kind: "equalsBinding" },
      { from: 4, to: 5, kind: "number" },
    ]);
    expect(semanticTokens("x + 1")).toEqual([
      { from: 0, to: 1, kind: "variableReference" },
      { from: 2, to: 3, kind: "operator" },
      { from: 4, to: 5, kind: "number" },
    ]);
    expect(semanticTokens("f(x) = x * 2")).toEqual([
      { from: 0, to: 1, kind: "functionDefinition" },
      { from: 1, to: 2, kind: "paren" },
      { from: 2, to: 3, kind: "parameter" },
      { from: 3, to: 4, kind: "paren" },
      { from: 5, to: 6, kind: "equalsBinding" },
      { from: 7, to: 8, kind: "parameter" },
      { from: 9, to: 10, kind: "operator" },
      { from: 11, to: 12, kind: "number" },
    ]);
    expect(semanticTokens("sqrt(9)")).toContainEqual({ from: 0, to: 4, kind: "functionCall" });
    expect(semanticTokens("2 + 2 = 4")).toContainEqual({ from: 6, to: 7, kind: "equalsResult" });
    expect(semanticTokens("3 coffees at 4.50")).toEqual([
      { from: 0, to: 1, kind: "number" },
      { from: 2, to: 9, kind: "islandProse" },
      { from: 10, to: 12, kind: "operatorWord" },
      { from: 13, to: 17, kind: "number" },
    ]);
    expect(semanticTokens("Bought 3 apples")).toEqual([
      { from: 0, to: 6, kind: "prose" },
      { from: 7, to: 8, kind: "number" },
      { from: 9, to: 15, kind: "prose" },
    ]);
    expect(semanticTokens("flight 447 at gate 12")).toEqual([
      { from: 0, to: 6, kind: "islandProse" },
      { from: 7, to: 10, kind: "number" },
      { from: 11, to: 13, kind: "operatorWord" },
      { from: 14, to: 18, kind: "islandProse" },
      { from: 19, to: 21, kind: "number" },
    ]);
    expect(semanticTokens("note x + 1")).toEqual([
      { from: 0, to: 4, kind: "islandProse" },
      { from: 5, to: 6, kind: "variableReference" },
      { from: 7, to: 8, kind: "operator" },
      { from: 9, to: 10, kind: "number" },
    ]);
    expect(semanticTokens("min")).toEqual([{ from: 0, to: 3, kind: "prose" }]);
    expect(semanticTokens("total + 1")).toContainEqual({ from: 0, to: 5, kind: "aggregate" });
    expect(semanticTokens("sum(1, 2, 3)")).toContainEqual({ from: 0, to: 3, kind: "functionCall" });
  });

  test("semantic tokens name the value form that is neither a literal nor a name", () => {
    expect(semanticTokens("@2 + 1")).toEqual([
      { from: 0, to: 2, kind: "lineReference" },
      { from: 3, to: 4, kind: "operator" },
      { from: 5, to: 6, kind: "number" },
    ]);
    expect(semanticTokens("3 coffees at @1")).toEqual([
      { from: 0, to: 1, kind: "number" },
      { from: 2, to: 9, kind: "islandProse" },
      { from: 10, to: 12, kind: "operatorWord" },
      { from: 13, to: 15, kind: "lineReference" },
    ]);
    expect(semanticTokens("Rent: @1 * 2")).toEqual([
      { from: 0, to: 4, kind: "label" },
      { from: 4, to: 5, kind: "labelSeparator" },
      { from: 6, to: 8, kind: "lineReference" },
      { from: 9, to: 10, kind: "operator" },
      { from: 11, to: 12, kind: "number" },
    ]);
    expect(semanticTokens("note @ here")).toContainEqual({ from: 5, to: 6, kind: "lineReference" });
  });

  test("whether a name resolved is a second statement about a span, never a kind on it", () => {
    expect(semanticTokens("missing + 1")).toContainEqual({
      from: 0,
      to: 7,
      kind: "variableReference",
    });
    expect(evaluateSheet("missing + 1").unresolvedNames).toEqual([[{ from: 0, to: 7 }]]);
    expect(evaluateSheet("x = 5\nmissing + y").unresolvedNames).toEqual([
      [],
      [
        { from: 0, to: 7 },
        { from: 10, to: 11 },
      ],
    ]);
    expect(
      evaluateSheet("total + 1\npi + 1\nf(x) = x * 2\nsqrt(9)\nBought 3 apples").unresolvedNames,
    ).toEqual([[], [], [], [], []]);
  });

  test("incremental evaluation reuses the unchanged prefix and reevaluates its dirty suffix", () => {
    const first = evaluateSheetIncrementally("x = 2\nx + 1\nx * 10");
    const second = evaluateSheetIncrementally("x = 2\nx + 2\nx * 10", first, 1);

    expect(second.evaluatedFrom).toBe(1);
    expect(second.evaluation).toEqual(evaluateSheet("x = 2\nx + 2\nx * 10"));

    const rebound = evaluateSheetIncrementally("x = 3\nx + 2\nx * 10", second, 0);
    expect(rebound.evaluatedFrom).toBe(0);
    expect(rebound.evaluation).toEqual(evaluateSheet("x = 3\nx + 2\nx * 10"));

    const renamedSource = "rate = 3\nx + 2\nx * 10";
    const renamed = evaluateSheetIncrementally(renamedSource, rebound, 1);
    expect(renamed.evaluatedFrom).toBe(0);
    expect(renamed.evaluation).toEqual(evaluateSheet(renamedSource));

    const truncatedSource = "rate = 3\nx + 2";
    const truncated = evaluateSheetIncrementally(truncatedSource, renamed, 2);
    expect(truncated.evaluatedFrom).toBe(2);
    expect(truncated.evaluation).toEqual(evaluateSheet(truncatedSource));

    const settings = { moneyMode: true };
    const moneySource = "rate = 3\nrate / 7";
    const ordinary = evaluateSheetIncrementally(moneySource, truncated, 1);
    const money = evaluateSheetIncrementally(moneySource, ordinary, 2, settings);
    expect(money.evaluatedFrom).toBe(0);
    expect(money.evaluation).toEqual(evaluateSheet(moneySource, settings));
  });

  test("incremental evaluation drops stale values and bindings from the dirty suffix", () => {
    const first = evaluateSheetIncrementally("a = 1\nb = 2\n3\ntotal");
    const source = "a = 1\nb + 1\ntotal";
    const second = evaluateSheetIncrementally(source, first, 1);

    expect(second.evaluatedFrom).toBe(1);
    expect(second.evaluation).toEqual(evaluateSheet(source));

    const spaced = evaluateSheetIncrementally("1 + 1\n\n2 + 2\ntotal");
    const joinedSource = "1 + 1\n3 + 3\ntotal";
    const joined = evaluateSheetIncrementally(joinedSource, spaced, 1);
    expect(joined.evaluation.results).toEqual(["2", "6", "8"]);
  });

  test("incremental evaluation reuses a prefix evaluated in Money Mode", () => {
    const settings = { moneyMode: true };
    const first = evaluateSheetIncrementally("0.004\n1 + 1", undefined, 0, settings);
    const second = evaluateSheetIncrementally("0.004\n1 + 2", first, 1, settings);

    expect(second.evaluatedFrom).toBe(1);
    expect(second.evaluation.results).toEqual([null, "3.00"]);
  });

  test("full-precision Results keep percent signs and write exponent 1000 in full", () => {
    expect(evaluateSheet("50%\n1e1000 + 0\n1e1001 + 0").fullPrecisionResults).toEqual([
      "50%",
      `1${"0".repeat(1000)}`,
      "1e+1001",
    ]);
  });

  test("percentage dispatch stays BigNumber-exact through the Phase 3 of operator", () => {
    expect(evaluateSheet("100 + 3%\n0.1 + 3%\n20% of 80").results).toEqual(["103", "0.103", "16"]);
  });

  test("variables are Unicode, case-sensitive, and resolved on token boundaries", () => {
    expect(
      evaluateSheet("café = 2\nRate = 3\nrate = 4\nrateTax = 5\ncafé + Rate + rate + rateTax"),
    ).toMatchObject({
      results: [null, null, null, null, "14"],
      diagnostics: [],
    });
  });

  test("bindings resolve in one top-down pass without retroactive dependency updates", () => {
    expect(evaluateSheet("x = y + 1\ny = 2\nx + 0\nx = y + 1\nx + 0")).toEqual({
      results: [null, null, null, "3", "3"],
      fullPrecisionResults: [null, null, null, "3", "3"],
      diagnostics: [
        { message: "Unknown name: y", line: 0, kind: "unknown-name" },
        { message: "Unknown name: x", line: 2, kind: "unknown-name" },
      ],
      unresolvedNames: [[{ from: 4, to: 5 }], [], [{ from: 0, to: 1 }], [], []],
    });
  });

  test("money mode is presentation-only", () => {
    const source =
      "1 / 3\n100 + 0\n1.005 + 0\n-1.005 + 0\nx = 0.004\ny = 0.004\nx + y\n\na = 0.004\nb = 0.004\nc = 0.004\ntotal";
    expect(evaluateSheet(source, { moneyMode: true }).results).toEqual([
      "0.33",
      "100.00",
      "1.01",
      "-1.01",
      null,
      null,
      "0.01",
      null,
      null,
      null,
      null,
      "0.01",
    ]);
    expect(evaluateSheet(source).results).toEqual([
      "0.333333333333333",
      "100",
      "1.005",
      "-1.005",
      null,
      null,
      "0.008",
      null,
      null,
      null,
      null,
      "0.012",
    ]);
  });

  test("verified formatter matches the complete research display case table", () => {
    const source = [
      "0.1 + 0.2",
      "19.99 * 3",
      "4.35 * 100",
      "1 / 3",
      "(1 / 3) * 3",
      "exp(log(5))",
      "sin(pi)",
      "cos(pi / 2)",
      "tan(pi)",
      "1e-30 + 0",
      "1e-50 + 0",
      "1e-61 + 0",
      "1000000 + 0",
      "0.000001234 + 0",
      "123456789 * 987654321",
      "2 ^ 64",
      "1e21 + 0",
      "10 ^ 25",
      "1 / 0",
      "0 / 0",
      "2 / 1",
      "1.50 + 0",
      "round(2.5)",
      "round(-2.5)",
    ].join("\n");

    expect(evaluateSheet(source)).toMatchObject({
      results: [
        "0.3",
        "59.97",
        "435",
        "0.333333333333333",
        "1",
        "5",
        "0",
        "0",
        "0",
        "1e-30",
        "1e-50",
        "1e-61",
        "1000000",
        "0.000001234",
        "121932631112635269",
        "18446744073709551616",
        "1e+21",
        "1e+25",
        "Infinity",
        "NaN",
        "2",
        "1.5",
        "3",
        "-3",
      ],
      diagnostics: [],
    });
  });

  test("full precision is distinct from display precision", () => {
    const evaluation = evaluateSheet("1 / 3", { moneyMode: true });
    expect(evaluation.results).toEqual(["0.33"]);
    expect(evaluation.fullPrecisionResults).toEqual([`0.${"3".repeat(64)}`]);
  });

  test("the value layer has no BigNumber downcast or raw-number entry path", () => {
    const runtimeSource = readFileSync(
      new URL("../../src/shared/engine/expression-runtime.ts", import.meta.url),
      "utf8",
    );

    expect(runtimeSource).not.toMatch(/\.toNumber\s*\(/u);
    expect(runtimeSource).not.toMatch(/\bFloatValue\b/u);
    expect(runtimeSource).toMatch(
      /function decimal\(source: string\): Decimal \{\s+return math\.bignumber\(source\)/u,
    );
    expect(runtimeSource.match(/math\.bignumber\(/gu)).toHaveLength(1);
    expect(evaluateSheet("9007199254740993 + 2").results).toEqual(["9007199254740995"]);
    expect(evaluateSheet("random()\nrandomInt(1, 2)")).toEqual({
      results: [null, null],
      fullPrecisionResults: [null, null],
      diagnostics: [
        { message: "Unknown function: random", line: 0 },
        { message: "Unknown function: randomInt", line: 1 },
      ],
      unresolvedNames: [[{ from: 0, to: 6 }], [{ from: 0, to: 9 }]],
    });
  });

  test("unknown words remain typed slots until runtime resolution", () => {
    expect(parseLine("mystery + 1")).toMatchObject({
      name: "Line",
      kind: "expression",
      statement: {
        type: "expression",
        expression: {
          type: "binary",
          left: { type: "word", text: "mystery", from: 0, to: 7 },
        },
      },
    });
    expect(parseLine("3 coffees at 4.50")).toMatchObject({
      statement: {
        type: "expression",
        prose: [{ type: "word", text: "coffees", from: 2, to: 9 }],
      },
    });
    expect(evaluateSheet("mystery + 1")).toEqual({
      results: [null],
      fullPrecisionResults: [null],
      diagnostics: [{ message: "Unknown name: mystery", line: 0, kind: "unknown-name" }],
      unresolvedNames: [[{ from: 0, to: 7 }]],
    });
  });

  test("name resolution honors bindings and leaves standalone prose inert", () => {
    const evaluation = evaluateSheet(
      "pi = 3\npi\npi + 1\nmin\nmin(3, 5)\nat\nmystery + 1\njust prose",
    );

    expect(evaluation.results).toEqual([null, "3", "4", null, "3", null, null, null]);
    expect(evaluation.diagnostics).toEqual([
      { message: "Unknown name: mystery", line: 6, kind: "unknown-name" },
    ]);
    expect(parseLine("at")).toMatchObject({
      name: "Line",
      statement: { type: "expression", expression: { type: "word", text: "at" } },
    });
  });

  test("user-defined functions use definition-time scope, shadow parameters, and stay exact", () => {
    const evaluation = evaluateSheet(
      [
        "x = 100",
        "fee = 0.1",
        "addFee(x, y) = x + y + fee",
        "fee = 99",
        "addFee(0.1, 0.2)",
        "min(a, b) = a - b",
        "min(9, 4)",
      ].join("\n"),
    );

    expect(evaluation.results).toEqual([null, null, null, null, "0.4", null, "5"]);
    expect(evaluation.fullPrecisionResults).toEqual([null, null, null, null, "0.4", null, "5"]);
    expect(evaluation.diagnostics).toEqual([]);
  });

  test("recursive function definitions fail locally without changing neighbouring Lines", () => {
    const evaluation = evaluateSheet(
      ["f(x) = f(x)", "1 + 1", "g(x) = h(x)", "h(x) = g(x)", "2 + 2"].join("\n"),
    );

    expect(evaluation).toEqual({
      results: [null, "2", null, null, "4"],
      fullPrecisionResults: [null, "2", null, null, "4"],
      diagnostics: [
        { message: "Recursive function definitions are not supported", line: 0 },
        { message: "Recursive function definitions are not supported", line: 3 },
      ],
      unresolvedNames: [[{ from: 7, to: 8 }], [], [{ from: 7, to: 8 }], [], []],
    });
  });

  test("the built-in exactness table stays BigNumber-only", () => {
    const evaluation = evaluateSheet(
      [
        "sqrt(4)",
        "cbrt(27)",
        "log(100, 10)",
        "log2(8)",
        "2^64",
        "9007199254740993 + 2",
        "factorial(30)",
      ].join("\n"),
    );

    expect(evaluation.results).toEqual([
      "2",
      "3",
      "2",
      "3",
      "18446744073709551616",
      "9007199254740995",
      "2.65252859812191e+32",
    ]);
    expect(evaluation.fullPrecisionResults).toEqual([
      "2",
      "3",
      "2",
      "3",
      "18446744073709551616",
      "9007199254740995",
      "265252859812191058636308480000000",
    ]);
    expect(evaluation.diagnostics).toEqual([]);
  });

  test("factorial and gamma reject non-integers, while erf is absent", () => {
    const runtimeSource = readFileSync(
      new URL("../../src/shared/engine/expression-runtime.ts", import.meta.url),
      "utf8",
    );
    const mathSource = readFileSync(
      new URL("../../src/shared/engine/math.ts", import.meta.url),
      "utf8",
    );

    expect(runtimeSource).not.toMatch(/\berf\b/u);
    expect(mathSource).not.toMatch(/\berf\b/u);
    expect(evaluateSheet("factorial(2.5)\ngamma(2.5)\nerf(1)")).toEqual({
      results: [null, null, null],
      fullPrecisionResults: [null, null, null],
      diagnostics: [
        { message: "factorial requires an integer argument", line: 0 },
        { message: "gamma requires an integer argument", line: 1 },
        { message: "Unknown function: erf", line: 2 },
      ],
      unresolvedNames: [[], [], [{ from: 0, to: 3 }]],
    });
  });

  test("every advertised deterministic built-in has a tree-shaken runtime export", () => {
    const source = [
      "sqrt(4)",
      "cbrt(27)",
      "nthRoot(27,3)",
      "abs(-2)",
      "sign(-2)",
      "round(2.5)",
      "ceil(1.1)",
      "floor(1.9)",
      "fix(-1.9)",
      "min(3,5)",
      "max(3,5)",
      "sum(1,2,3)",
      "mean(1,2,3)",
      "median(1,2,3)",
      "hypot(3,4)",
      "gcd(12,18)",
      "lcm(12,18)",
      "exp(0)",
      "log(100,10)",
      "log10(100)",
      "log2(8)",
      "sin(0)",
      "cos(0)",
      "tan(0)",
      "asin(0)",
      "acos(1)",
      "atan(0)",
      "atan2(0,1)",
      "sinh(0)",
      "cosh(0)",
      "tanh(0)",
      "sec(0)",
      "csc(1)",
      "cot(1)",
      "factorial(5)",
      "gamma(5)",
      "mod(10,3)",
      "pi + e + tau + phi",
    ].join("\n");
    const evaluation = evaluateSheet(source);
    expect(evaluation.diagnostics).toEqual([]);
    expect(evaluation.results).not.toContain(null);
  });
});
