import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 30_000,
  use: {
    baseURL: "http://127.0.0.1:4321/calcout/",
    ...devices["Desktop Chrome"],
  },
  webServer: {
    command: "bun run build && bunx astro preview --host 127.0.0.1 --port 4321 --ignore-lock",
    url: "http://127.0.0.1:4321/calcout/",
    reuseExistingServer: !process.env.CI,
  },
});
