/** @type {import("@stryker-mutator/api/core").PartialStrykerOptions} */
export default {
  testRunner: "vitest",
  vitest: { configFile: "vitest.mutation.config.ts" },
  mutate: ["src/shared/engine/aggregate-decimal.ts", "src/shared/engine/sheet-evaluator.ts"],
  reporters: ["clear-text", "progress", "html"],
  htmlReporter: { fileName: "reports/mutation/index.html" },
  coverageAnalysis: "perTest",
  thresholds: { high: 90, low: 80, break: null },
  tempDirName: ".stryker-tmp",
  tsconfigFile: "",
  ignorePatterns: ["/*", "!/src", "!/tests", "!/package.json", "!/tsconfig.json", "!/vite.shared.ts", "!/vitest.mutation.config.ts"],
};
