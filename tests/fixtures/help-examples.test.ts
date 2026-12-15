import { describe, expect, test } from "vitest";

import { BUILTIN_NAMES, evaluateSheet } from "../../src/shared/engine";
import { BUILTIN_DOCUMENTATION, HELP_FIXTURES } from "../../src/views/help";

describe("Help examples", () => {
  test.each(HELP_FIXTURES)("$name", ({ source, displaySettings, expected }) => {
    const evaluation = evaluateSheet(source, displaySettings);
    expect(evaluation.results).toEqual(expected.results);
    expect(evaluation.diagnostics).toEqual(expected.diagnostics ?? []);
  });

  test("document every built-in when BUILTIN_NAMES changes", () => {
    const documented = new Set(BUILTIN_DOCUMENTATION.map(({ name }) => name));
    expect(documented).toEqual(BUILTIN_NAMES);
  });
});
