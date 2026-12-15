import type { EvaluationFixture } from "./types";

export const builtinFixtures: EvaluationFixture[] = [
  {
    name: "the deterministic built-in exactness table stays BigNumber-only",
    source: "sqrt(4)\ncbrt(27)\nlog(100, 10)\nlog2(8)\n2^64\n9007199254740993 + 2\nfactorial(30)",
    expected: {
      results: [
        "2",
        "3",
        "2",
        "3",
        "18446744073709551616",
        "9007199254740995",
        "2.65252859812191e+32",
      ],
    },
  },
];
