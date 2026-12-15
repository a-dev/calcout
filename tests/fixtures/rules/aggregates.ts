import type { EvaluationFixture } from "./types";

export const aggregateFixtures: EvaluationFixture[] = [
  {
    name: "an Aggregate of opposite infinities is NaN",
    source: "1/0\n-1/0\ntotal",
    expected: { results: ["Infinity", "-Infinity", "NaN"] },
  },
  {
    name: "an Aggregate of matching infinities keeps the infinity",
    source: "-1/0\n-1/0\ntotal\n\n1/0\n1/0\ntotal",
    expected: {
      results: ["-Infinity", "-Infinity", "-Infinity", null, "Infinity", "Infinity", "Infinity"],
    },
  },
  {
    name: "an Aggregate that cancels out is zero",
    source: "5\n-5\ntotal",
    expected: { results: [null, "-5", "0"] },
  },
  {
    name: "a negative Aggregate keeps its sign",
    source: "-5\n-7\ntotal",
    expected: { results: ["-5", "-7", "-12"] },
  },
  {
    name: "an Aggregate borrows across empty digit chunks",
    source: "1e21\n-1\ntotal\n\n-1e21\n1\ntotal",
    expected: {
      results: [
        null,
        "-1",
        "999999999999999999999",
        null,
        "-1e+21",
        null,
        "-999999999999999999999",
      ],
    },
  },
  {
    name: "an Aggregate carries across empty digit chunks",
    source: "9999999\n1\n1e21\nS: total\nS - 1e21",
    expected: { results: [null, null, null, "1.00000000000001e+21", "10000000"] },
  },
  {
    name: "an Aggregate rounds a digit beyond the 64 significant digits",
    source: "1e63\n0.5\nS: total\nS - 1e63",
    expected: { results: [null, null, "1e+63", "1"] },
  },
  {
    name: "an Aggregate stops borrowing at a chunk that the borrow clears",
    source: "1e14\n1e7\n-1\ntotal",
    expected: { results: [null, null, "-1", "100000009999999"] },
  },
  {
    name: "an average over 100 Lines keeps the digits that its rounding needs",
    source: ["1e63", "0.5", ...Array<string>(98).fill("0"), "S: average", "S - 1e61"].join("\n"),
    expected: { results: [...Array<null>(100).fill(null), "1e+61", "0.01"] },
  },
];
