# Evaluator fixtures

[evaluate-sheet.test.ts](evaluate-sheet.test.ts) runs the language cases in [rules](rules). Each case pairs source text with expected Results and any expected diagnostics.

Use explicit decimal strings for Results and `null` for Lines without a Result. Edit the expectations by hand when a language rule changes. Update [Help](../../src/views/help.astro) to match.

The [Export File example](export-files/format-example.calcout.json) is a separate fixture for the [format reference](../../docs/format.md).
