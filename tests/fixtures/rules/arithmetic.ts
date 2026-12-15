import type { EvaluationFixture } from "./types";

export const arithmeticFixtures: EvaluationFixture[] = [
  {
    name: "empty Sheet has no Results",
    source: "",
    expected: { results: [] },
  },
  {
    name: "arithmetic respects precedence, associativity, and parentheses",
    source: "2 + 2\n2 + 3 * 4\n(2 + 3) * 4\n2 ^ 3 ^ 2\n-2 * 3",
    expected: { results: ["4", "14", "20", "512", "-6"] },
  },
  {
    name: "exact decimal arithmetic uses fixed-decimal strings",
    source: "0.1 + 0.2\n0.3 - 0.1\n4.35 * 100",
    expected: { results: ["0.3", "0.2", "435"] },
  },
  {
    name: "division edge cases remain renderable",
    source: "1 / 0\n0 / 0",
    expected: { results: ["Infinity", "NaN"] },
  },
  {
    name: "bare literal has no Result",
    source: "3",
    expected: { results: [null], diagnostics: [] },
  },
];
