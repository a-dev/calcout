import react from "@vitejs/plugin-react";
import { playwright } from "@vitest/browser-playwright";
import { defaultExclude, defineConfig, defineProject } from "vitest/config";

import { reactCompiler, sharedViteConfig } from "./vite.shared.ts";

const unitProject = defineProject({
  resolve: sharedViteConfig.resolve,
  test: {
    name: "node",
    environment: "node",
    include: ["src/**/*.spec.{ts,tsx}", ".storybook/**/*.spec.ts", "tests/fixtures/**/*.test.ts"],
    exclude: [...defaultExclude],
  },
});

const browserProject = defineProject({
  resolve: sharedViteConfig.resolve,
  css: sharedViteConfig.css,
  plugins: [react(), reactCompiler()],
  optimizeDeps: {
    exclude: ["vitest-browser-react"],
    include: [
      "react",
      "react-dom",
      "react/jsx-runtime",
      "react/jsx-dev-runtime",
      "@base-ui/react",
      "@base-ui/react/button",
      "@base-ui/react/input",
      "@base-ui/react/toast",
      "@codemirror/state",
      "@codemirror/view",
      "mathjs",
      "effect",
      "idb",
    ],
  },
  test: {
    name: "browser",
    include: ["src/**/*.test.{ts,tsx}"],
    exclude: [...defaultExclude],
    setupFiles: ["./vitest.browser-setup.ts"],
    globals: true,
    testTimeout: 2000,
    css: {
      modules: {
        classNameStrategy: "non-scoped",
      },
    },
    browser: {
      enabled: true,
      provider: playwright({ contextOptions: { reducedMotion: "reduce" } }),
      instances: [{ browser: "chromium" }],
    },
  },
});

export default defineConfig({
  resolve: sharedViteConfig.resolve,
  test: {
    projects: [unitProject, browserProject],
  },
});
