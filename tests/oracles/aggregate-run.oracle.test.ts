/**
 * This oracle checks the displayed Results on either side of an Aggregate Line
 * through evaluateSheet. A Label Line can name the aggregate for later use.
 *
 * evaluateSheet("1 + 0\nSubtotal: total\ntotal").results // → ["1", "1", null]
 * evaluateSheet("1 + 0\nSubtotal: total\n2 + 0\ntotal").results // → ["1", "1", "2", "2"]
 *
 * For every generated pair of Aggregate Lines, the first ends the previous run
 * whether bare or labeled. The second uses only the values after that boundary.
 * See Help, “Aggregate Lines”, and the local maintainer decision of 2026-12-04.
 *
 * For every generated permutation of the same evaluated Line values, the
 * aggregate rounds the final Result once, dividing the exact sum first for
 * average. See the local maintainer decision of 2026-12-04 and docs/SPEC.md.
 *
 * The model computes each aggregate from the values on its side of the boundary.
 * The driver checks both forms on the same Sheet and reads a labeled Result back
 * as a Variable. These histories use up to two integer values per run, optional
 * blank Lines before the second aggregate, and ordinary display settings.
 */
import { differs, oracleProperty, pass } from "@tanstack/oracles";
import * as fc from "fast-check";

import { evaluateSheet } from "../../src/shared/engine";

const law = "Aggregate Lines end the previous run";
const checkpoint = "displayed Results";
const words = fc.constantFrom("total", "sum", "average", "count");
const value = fc.integer({ min: 1, max: 100 });
const values = fc.array(value, { minLength: 1, maxLength: 2 });
const arbitrary = fc.record({
  before: values,
  after: fc.array(value, { maxLength: 2 }),
  first: words,
  second: words,
  blankLines: fc.integer({ min: 0, max: 2 }),
});

function aggregateResult(word: string, run: number[]): string | null {
  if (run.length === 0) return null;
  if (word === "count") return String(run.length);
  const sum = run.reduce((total, entry) => total + entry, 0);
  return String(word === "average" ? sum / run.length : sum);
}

function valueLines(run: number[]): string[] {
  return run.flatMap((entry, index) => {
    const line = `${entry} + 0`;
    return index === 0 ? [line] : ["Notes", line];
  });
}

oracleProperty({
  id: "calcout.aggregate-run",
  owns: ["src/shared/engine/sheet-evaluator.ts#aggregateValue"],
  law: {
    statement:
      "For every generated pair of Aggregate Lines, the first ends the previous run whether bare or labeled, and the second uses only values after that boundary.",
    authority: "Help, Aggregate Lines, and local maintainer decision, 2026-12-04.",
    limits:
      "Up to two bounded integer values per run, optional blank Lines immediately above the second aggregate, and ordinary display settings.",
  },
  histories: {
    arbitrary,
    runs: 100,
    fixedSeeds: [1204],
    states: ["empty next run", "next run has a value"],
    constructed: [
      {
        name: "empty next run",
        enters: ["empty next run"],
        build: (history) => ({ ...history, after: [] }),
      },
      {
        name: "next run has a value",
        enters: ["next run has a value"],
        build: (history) => ({ ...history, after: [30, 100] }),
      },
    ],
  },
  reached: ({ after }) => [after.length === 0 ? "empty next run" : "next run has a value"],
  model({ before, after, first, second }) {
    const firstResult = aggregateResult(first, before);
    const secondResult = aggregateResult(second, after);
    return [
      [firstResult, secondResult],
      [firstResult, secondResult, firstResult],
    ];
  },
  driver({ before, after, first, second, blankLines }, observe) {
    const firstLines = valueLines(before);
    const nextRun = valueLines(after);
    const tail = [...nextRun, ...Array<string>(blankLines).fill(""), second];
    const bare = evaluateSheet([...firstLines, first, ...tail].join("\n")).results;
    const labeled = evaluateSheet(
      [...firstLines, `Subtotal: ${first}`, ...tail, "Subtotal + 0"].join("\n"),
    ).results;
    observe(checkpoint, [
      [bare[firstLines.length], bare.at(-1)],
      [labeled[firstLines.length], ...labeled.slice(-2)],
    ]);
  },
  check(_history, observations, expected) {
    return differs(checkpoint, law, observations[0]?.value, expected) ?? pass;
  },
  calibrations: [
    {
      name: "the labeled aggregate leaks into the empty run",
      law,
      history: { constructed: "empty next run" },
      corrupt: (trace) =>
        trace.map((entry) => ({
          ...entry,
          value: [
            ["1", null],
            ["1", "2", "1"],
          ],
        })),
    },
  ],
});

const orderLaw = "Aggregate Results are independent of Line order";

function roundedHundredths(hundredths: bigint): string {
  const sign = hundredths < 0n ? "-" : "";
  let digits = (hundredths < 0n ? -hundredths : hundredths).toString();
  const discarded = Math.max(0, digits.length - 64);
  if (discarded > 0) {
    const unit = 10n ** BigInt(discarded);
    const rounded = ((BigInt(digits) + unit / 2n) / unit) * unit;
    digits = rounded.toString();
  }
  digits = digits.padStart(3, "0");
  const fraction = digits.slice(-2).replace(/0+$/, "");
  return sign + digits.slice(0, -2) + (fraction === "" ? "" : `.${fraction}`);
}

oracleProperty({
  id: "calcout.aggregate-order",
  owns: ["src/shared/engine/sheet-evaluator.ts#aggregateValue"],
  law: {
    statement:
      "For every generated Aggregate run, permutations produce the same correctly rounded Result from its evaluated Line values.",
    authority: "Local maintainer decision, 2026-12-04.",
    limits:
      "Generated finite runs of four integer values, with opposing large values and a small signed adjustment.",
  },
  histories: {
    arbitrary: fc.record({
      exponent: fc.integer({ min: 1, max: 160 }),
      residual: fc.integer({ min: -100, max: 100 }),
      coefficient: fc.integer({ min: 1, max: 99 }),
      exponentOffset: fc.constantFrom(0, 7, 21),
      word: fc.constantFrom("total", "sum", "average", "count"),
    }),
    runs: 100,
    fixedSeeds: [1204],
    states: ["wide cancellation", "exact zero", "rounding tie", "carry across a gap"],
    constructed: [
      {
        name: "wide cancellation",
        enters: ["wide cancellation"],
        build: (history) => ({
          ...history,
          exponent: 100,
          exponentOffset: 0,
          coefficient: 1,
          residual: 3,
        }),
      },
      {
        name: "exact zero",
        enters: ["exact zero"],
        build: (history) => ({
          ...history,
          exponent: 100,
          exponentOffset: 0,
          coefficient: 1,
          residual: 0,
        }),
      },
      {
        name: "rounding tie",
        enters: ["rounding tie"],
        build: (history) => ({
          ...history,
          exponent: 64,
          exponentOffset: 0,
          coefficient: 3,
          residual: -5,
          word: "sum" as const,
        }),
      },
      {
        name: "carry across a gap",
        enters: ["carry across a gap"],
        build: (history) => ({ ...history, exponent: 6, exponentOffset: 21, coefficient: 99 }),
      },
    ],
  },
  reached: ({ exponent, exponentOffset, coefficient, residual, word }) => [
    ...(exponent >= 80 && exponentOffset === 0 && coefficient === 1 ? ["wide cancellation"] : []),
    ...(exponentOffset === 0 && coefficient === 1 && residual === 0 ? ["exact zero"] : []),
    ...(exponent === 64 &&
    exponentOffset === 0 &&
    coefficient === 3 &&
    residual === -5 &&
    word === "sum"
      ? ["rounding tie"]
      : []),
    ...(exponent === 6 && exponentOffset === 21 && coefficient === 99
      ? ["carry across a gap"]
      : []),
  ],
  model({ exponent, exponentOffset, residual, coefficient, word }) {
    const sum =
      10n ** BigInt(exponent + exponentOffset) -
      BigInt(coefficient) * 10n ** BigInt(exponent) +
      BigInt(residual);
    const expected =
      word === "count" ? "4" : roundedHundredths(sum * (word === "average" ? 25n : 100n));
    return Array<string>(4).fill(expected);
  },
  driver({ exponent, exponentOffset, residual, coefficient, word }, observe) {
    const large = `1e${exponent + exponentOffset} + 0`;
    const negative = `-${coefficient}e${exponent} + 0`;
    const small = `${residual} + 0`;
    const zero = "0 + 0";
    const orders = [
      [large, negative, small, zero],
      [small, negative, large, zero],
      [zero, small, large, negative],
      [negative, zero, small, large],
    ];
    observe(
      checkpoint,
      orders.map((lines) => evaluateSheet([...lines, word].join("\n")).fullPrecisionResults.at(-1)),
    );
  },
  check(_history, observations, expected) {
    return differs(checkpoint, orderLaw, observations[0]?.value, expected) ?? pass;
  },
  calibrations: [
    {
      name: "one permutation loses the residual",
      law: orderLaw,
      history: { constructed: "wide cancellation" },
      corrupt: (trace) => trace.map((entry) => ({ ...entry, value: [null, "0", null, null] })),
    },
  ],
});

const nonfiniteLaw = "Nonfinite Aggregate Results are independent of Line order";

oracleProperty({
  id: "calcout.aggregate-nonfinite",
  owns: ["src/shared/engine/sheet-evaluator.ts#aggregateValue"],
  law: {
    statement:
      "For every tested combination of nonfinite Line values, reordering them leaves the Aggregate Result unchanged.",
    authority: "docs/SPEC.md, Values and display and Sheet language rules.",
    limits: "A finite value and one or two nonfinite values, under ordinary display settings.",
  },
  histories: {
    enumerated: ["total", "sum", "average", "count"].flatMap((word) =>
      [
        { lines: ["1 / 0"], expected: "Infinity" },
        { lines: ["-1 / 0"], expected: "-Infinity" },
        { lines: ["1 / 0", "1 / 0"], expected: "Infinity" },
        { lines: ["1 / 0", "-1 / 0"], expected: "NaN" },
        { lines: ["0 / 0", "1 / 0"], expected: "NaN" },
      ].map((entry) => ({ word, ...entry })),
    ),
  },
  model({ word, lines, expected }) {
    return word === "count" ? String(lines.length + 1) : expected;
  },
  driver({ word, lines }, observe) {
    const run = ["17 + 0", ...lines];
    for (const order of [run, [...run].reverse()]) {
      observe(checkpoint, evaluateSheet([...order, word].join("\n")).fullPrecisionResults.at(-1));
    }
  },
  check(_history, observations, expected) {
    return (
      differs(
        checkpoint,
        nonfiniteLaw,
        observations.map(({ value }) => value),
        [expected, expected],
      ) ?? pass
    );
  },
  calibrations: [
    {
      name: "opposite permutations disagree",
      law: nonfiniteLaw,
      history: { enumerated: 0 },
      corrupt: (trace) => [...trace.slice(0, 1), { checkpoint, value: "0" }],
    },
  ],
});

const midpointLaw = "Aggregate rounding preserves the side of a midpoint";

oracleProperty({
  id: "calcout.aggregate-midpoint",
  owns: ["src/shared/engine/sheet-evaluator.ts#aggregateValue"],
  law: {
    statement:
      "For every generated Aggregate run straddling a rounding midpoint, the exact Result determines which way it rounds.",
    authority:
      "docs/SPEC.md, Sheet language rules. Calcout rounds the exact aggregate Result after any division.",
    limits:
      "A decimal midpoint near 1, a signed perturbation far below the displayed precision, and either Line order.",
  },
  histories: {
    arbitrary: fc.record({
      exponent: fc.integer({ min: 120, max: 240 }),
      direction: fc.constantFrom("below", "above"),
      word: fc.constantFrom("sum", "total", "average"),
    }),
    runs: 100,
    fixedSeeds: [1204],
    states: ["below midpoint", "above midpoint"],
    constructed: [
      {
        name: "below midpoint",
        enters: ["below midpoint"],
        build: (history) => ({ ...history, direction: "below" as const }),
      },
      {
        name: "above midpoint",
        enters: ["above midpoint"],
        build: (history) => ({ ...history, direction: "above" as const }),
      },
    ],
  },
  reached: ({ direction }) => [`${direction} midpoint`],
  model({ direction }) {
    const result = direction === "below" ? "1" : `1.${"0".repeat(62)}1`;
    return [result, result];
  },
  driver({ direction, exponent, word }, observe) {
    const adjustment = `${direction === "below" ? "-" : ""}1e-${exponent} + 0`;
    const run =
      word === "average"
        ? ["4 + 0", "2e-63 + 0", adjustment, "0 + 0"]
        : ["1 + 0", "5e-64 + 0", adjustment];
    observe(
      checkpoint,
      [run, [...run].reverse()].map((lines) =>
        evaluateSheet([...lines, word].join("\n")).fullPrecisionResults.at(-1),
      ),
    );
  },
  check(_history, observations, expected) {
    return differs(checkpoint, midpointLaw, observations[0]?.value, expected) ?? pass;
  },
  calibrations: [
    {
      name: "the small positive value is lost before rounding",
      law: midpointLaw,
      history: { constructed: "above midpoint" },
      corrupt: () => [{ checkpoint, value: ["1", "1"] }],
    },
  ],
});
