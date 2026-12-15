export default {
  extends: ["stylelint-config-standard", "stylelint-config-clean-order/error"],
  ignoreFiles: [
    "dist/**",
    ".astro/**",
    "storybook-static/**",
    "tests/css-modules/dist/**",
  ],
  overrides: [
    {
      files: ["src/**/*.module.css"],
      rules: { "function-disallowed-list": ["color-mix"] },
    },
  ],
  rules: {
    "selector-pseudo-class-no-unknown": [
      true,
      {
        ignorePseudoClasses: ["global"],
      },
    ],
    "property-no-unknown": [
      true,
      {
        ignoreProperties: ["composes"],
      },
    ],
    "selector-class-pattern": [
      "^(cm-[A-Za-z0-9-]+|([a-z][a-z0-9]*)(-[a-z0-9]+)*)$",
      {
        message: (name) =>
          `Expected class selector "${name}" to be kebab-case (or a CodeMirror "cm-" class)`,
      },
    ],
    "custom-property-pattern": [
      "^_?([a-z][a-z0-9]*)(-[a-z0-9]+)*$",
      {
        message: (name) =>
          `Expected custom property name "${name}" to be kebab-case, optionally prefixed with "_" for private component properties`,
      },
    ],
  },
};
