// @ts-check
import { defineConfig, fontProviders } from "astro/config";
import react from "@astrojs/react";
import { patchCssModules } from "vite-css-modules";

import { base } from "./build.config.mjs";
import { reactCompiler, sharedViteConfig } from "./vite.shared.ts";

export default defineConfig({
  site: "https://a-dev.github.io",
  base,
  integrations: [react()],
  fonts: [
    {
      provider: fontProviders.google(),
      name: "Atkinson Hyperlegible Next",
      cssVariable: "--font-atkinson",
      weights: ["200 800"],
      styles: ["normal", "italic"],
      subsets: ["latin", "latin-ext"],
      fallbacks: ["system-ui", "sans-serif"],
    },
  ],
  vite: {
    ...sharedViteConfig,
    define: {
      __CALCOUT_BUILD_DATE__: JSON.stringify(
        process.env.CALCOUT_BUILD_DATE ?? new Date().toISOString(),
      ),
      __CALCOUT_BUILD_SHA__: JSON.stringify(
        process.env.CALCOUT_BUILD_SHA?.slice(0, 7) ?? process.env.GITHUB_SHA?.slice(0, 7) ?? "dev",
      ),
    },
    plugins: [
      reactCompiler(),
      patchCssModules({
        declarationMap: true,
        generateSourceTypes: true,
      }),
    ],
    optimizeDeps: {
      include: ["react", "react-dom", "react-dom/client", "react/jsx-runtime"],
    },
  },
});
