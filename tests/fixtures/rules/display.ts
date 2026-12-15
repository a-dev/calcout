import type { EvaluationFixture } from "./types";

export const displayFixtures: EvaluationFixture[] = [
  {
    name: "verified formatter preserves integers and rounds display values",
    source:
      "1 / 3\n123456789 * 987654321\n1000000 + 0\n0.000001234 + 0\n1e-30 + 0\n1e21 + 0\n2 / 1",
    expected: {
      results: [
        "0.333333333333333",
        "121932631112635269",
        "1000000",
        "0.000001234",
        "1e-30",
        "1e+21",
        "2",
      ],
    },
  },
  {
    name: "Money Mode changes display strings but keeps sub-cent arithmetic exact",
    source: "x = 0.004\ny = 0.004\nx + y\n\na = 0.004\nb = 0.004\nc = 0.004\ntotal",
    displaySettings: { moneyMode: true },
    expected: { results: [null, null, "0.01", null, null, null, null, "0.01"] },
  },
  {
    name: "display keeps 21-digit integers and the smallest unsnapped exponent",
    source: "123456789012345678901 + 0\n1e-62 + 0",
    expected: { results: ["123456789012345678901", "1e-62"] },
  },
  {
    name: "Money Mode writes exponent 1000 in full and larger exponents compactly",
    source: "1e1000 + 0\n1e1001 + 0",
    displaySettings: { moneyMode: true },
    expected: { results: [`1${"0".repeat(1000)}.00`, "1e+1001"] },
  },
];
