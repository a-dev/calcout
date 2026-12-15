import type { EvaluationFixture } from "./types";

export const percentageFixtures: EvaluationFixture[] = [
  {
    name: "percentages are typed scalars",
    source: "8%\n100 + 3%\n100 - 3%\n50 * 20%\n200 * 15%\nmod(10, 3)",
    expected: { results: ["8%", "103", "97", "10", "30", "1"] },
  },
];
