import { defaultExclude, defineConfig } from "vitest/config";

import { sharedViteConfig } from "./vite.shared.ts";

export default defineConfig({
  resolve: sharedViteConfig.resolve,
  test: {
    environment: "node",
    include: ["src/**/*.spec.{ts,tsx}", "tests/fixtures/**/*.test.ts"],
    exclude: [...defaultExclude],
  },
});
