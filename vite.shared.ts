import { fileURLToPath, URL } from "node:url";
import babel from "@rolldown/plugin-babel";
import { reactCompilerPreset } from "@vitejs/plugin-react";
import type { PluginOption, UserConfig } from "vite";

export function reactCompiler(): PluginOption {
  return babel({ presets: [reactCompilerPreset()] });
}

export const sharedViteConfig = {
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "#styles": fileURLToPath(new URL("./src/shared/styles", import.meta.url)),
      "#storybook": fileURLToPath(new URL(".storybook", import.meta.url)),
    },
  },
  css: {
    devSourcemap: true,
    modules: {
      localsConvention: "camelCaseOnly",
    },
  },
} satisfies UserConfig;
