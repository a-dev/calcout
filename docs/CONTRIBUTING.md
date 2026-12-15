# Contributing

Follow the [local setup instructions](../README.md#run-locally). Run `bun run verify` before you open a pull request. Bun runs the project scripts. Node runs Astro, Vite, and Vitest.

## Make a change

- Use the terms in the [glossary](GLOSSARY.md).
- Follow the import rules in the [architecture guide](architecture.md).
- For a language change, update [Help](../src/views/help.astro) and the [evaluator fixtures](../tests/fixtures/README.md).
- For a color change, select or mix palette steps in [colors.css](../src/shared/styles/vars/colors.css). Do not edit [palette.css](../src/shared/styles/vars/palette.css). Run `bun run measure:contrast`.
- Use only code with a compatible license.

## Choose a test

- `bun run test` runs the evaluator and other Node tests. Compare Results as decimal strings. Write fixture expectations by hand. Do not use snapshots.
- `bun run test:browser` runs tests for shared UI components. Test behavior that the user sees, such as keyboard focus.
- `bun run test:mutation` runs Stryker on the decimal accumulator and the Sheet evaluator. Kill a surviving mutant with an evaluator fixture, or confirm that the mutant is equivalent.
- `bun run test:e2e` runs Playwright tests for navigation, the service worker, and multiple tabs.
- The [release checks](plan.md#release-checks) cover installed apps and screen readers.

## Saves

Show a saved state only after the write succeeds. If the write fails, keep the Sheet in memory and tell the user.

## Static hosting

`bun run build` builds the app and the service worker. GitHub Pages serves the app at `/calcout/`. Add `import.meta.env.BASE_URL` before each asset URL that the app makes at runtime.
