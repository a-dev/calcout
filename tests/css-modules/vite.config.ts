import { fileURLToPath, URL } from "node:url";

import { defineConfig } from "vite";
import { patchCssModules } from "vite-css-modules";

export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  resolve: {
    alias: {
      "#styles": fileURLToPath(new URL("../../src/shared/styles", import.meta.url)),
    },
  },
  css: {
    modules: {
      localsConvention: "camelCaseOnly",
    },
  },
  plugins: [
    patchCssModules({
      declarationMap: true,
      generateSourceTypes: true,
    }),
  ],
});
