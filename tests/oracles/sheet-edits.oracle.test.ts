/**
 * An incremental Sheet evaluation owes the same Results, precision, diagnostics,
 * and unresolved names as a fresh evaluation of the edited text. The spec says
 * Calcout evaluates the whole Sheet on every edit.
 *
 * evaluateSheetIncrementally("x = 2\nx + 1", previous, 0).evaluation
 * // → the fresh evaluation of "x = 2\nx + 1"
 *
 * evaluateSheetIncrementally("x = 2\nx + 2", previous, 1).evaluatedFrom
 * // → a positive Line offset within the unchanged prefix
 *
 * Generated edits can change both the nearest Variable definition and the
 * Line read by a positional reference. Start fresh at each model checkpoint
 * and give the incremental evaluation only the previous cache and dirty Line.
 * For every generated late edit with the same Display Settings and a dirty
 * Line at the edit, a positive restart offset must lie within the unchanged
 * prefix. See the local maintainer decision of 2026-12-04.
 */
import { differs, oracleProperty, pass } from "@tanstack/oracles";
import * as fc from "fast-check";

import {
  evaluateSheet,
  evaluateSheetIncrementally,
  type EvaluationCache,
} from "../../src/shared/engine";

const law = "Incremental evaluation matches fresh Sheet evaluation";
const checkpoint = "Sheet evaluations";
const freshCheckpoint = "Fresh evaluations";
const errorCheckpoint = "Evaluation error";
const lines = fc.constantFrom(
  "x = 1",
  "x = 10",
  "x + 1",
  "@1 + 1",
  "@2 + 1",
  "",
  "# stop",
  "Notes",
  "3 + 0",
  "total",
  "Subtotal: total",
  "Subtotal + 1",
);
const edit = fc.record({
  kind: fc.constantFrom("insert", "remove", "replace"),
  position: fc.nat(30),
  line: lines,
  moneyMode: fc.boolean(),
  dirtyOffset: fc.integer({ min: 0, max: 1 }),
});
const arbitrary = fc.record({
  initial: fc.array(lines, { maxLength: 6 }),
  edits: fc.array(edit, { minLength: 1, maxLength: 8 }),
});
type History = ReturnType<typeof arbitrary.generate>["value"];

function renderEdits({ initial, edits }: History) {
  const current = [...initial];
  return edits.map(({ kind, line, position, moneyMode, dirtyOffset }) => {
    const index = position % (current.length + 1);
    switch (kind) {
      case "insert":
        current.splice(index, 0, line);
        break;
      case "remove":
        current.splice(index, 1);
        break;
      case "replace":
        current.splice(index, 1, line);
        break;
    }
    return { source: current.join("\n"), index: index + dirtyOffset, settings: { moneyMode } };
  });
}

oracleProperty({
  id: "calcout.sheet-edits",
  owns: [
    "src/shared/engine/sheet-evaluator.ts#reusableState",
    "src/shared/engine/sheet-evaluator.ts#scopeFromBindings",
  ],
  law: {
    statement:
      "For every generated Line edit, incremental evaluation returns the same evaluation as a fresh run on the edited Sheet.",
    authority: "docs/SPEC.md, Sheet language. Calcout evaluates the whole Sheet on every edit.",
    limits:
      "Generated insertions, removals, and replacements over a bounded vocabulary. Cache reuse itself is a performance detail.",
  },
  histories: {
    arbitrary,
    runs: 100,
    fixedSeeds: [1204],
    states: ["reference moves"],
    constructed: [
      {
        name: "reference moves",
        enters: ["reference moves"],
        build: ({ edits }): History => ({
          initial: ["x = 1", "x = 10", "@2 + 1"],
          edits: [
            { kind: "insert", position: 1, line: "", moneyMode: false, dirtyOffset: 1 },
            { kind: "remove", position: 1, line: "", moneyMode: false, dirtyOffset: 1 },
            ...edits,
          ],
        }),
      },
    ],
  },
  reached: ({ initial, edits }) =>
    initial[2] === "@2 + 1" && edits[0]?.kind === "insert" && edits[0].position === 1
      ? ["reference moves"]
      : [],
  model: ({ edits }) => edits.length,
  driver(history, observe) {
    try {
      let cache: EvaluationCache = evaluateSheetIncrementally(history.initial.join("\n"));
      const plans = renderEdits(history);
      const evaluations = plans.map(({ source, index, settings }) => {
        cache = evaluateSheetIncrementally(source, cache, index, settings);
        return cache.evaluation;
      });
      observe(checkpoint, evaluations);
      observe(
        freshCheckpoint,
        plans.map(({ source, settings }) => evaluateSheet(source, settings)),
      );
    } catch (error) {
      observe(errorCheckpoint, error instanceof Error ? error.message : String(error));
    }
  },
  check(_history, observations, expectedCount) {
    const error = observations.find(({ checkpoint }) => checkpoint === errorCheckpoint);
    const incremental = observations.find((entry) => entry.checkpoint === checkpoint)?.value;
    const fresh = observations.find((entry) => entry.checkpoint === freshCheckpoint)?.value;
    return (
      differs(errorCheckpoint, law, error?.value, undefined) ??
      differs(freshCheckpoint, law, Array.isArray(fresh) ? fresh.length : 0, expectedCount) ??
      differs(checkpoint, law, incremental, fresh) ??
      pass
    );
  },
  calibrations: [
    {
      name: "an edit checkpoint returns stale Results",
      law,
      history: { constructed: "reference moves" },
      corrupt: (trace, history) =>
        trace.map((entry) =>
          entry.checkpoint === checkpoint
            ? {
                ...entry,
                value: history.edits.map(() => evaluateSheet(history.initial.join("\n"))),
              }
            : entry,
        ),
    },
  ],
});

const reuseLaw = "Late edits reuse an unchanged Sheet prefix";
const restartCheckpoint = "Evaluation restart Line";

oracleProperty({
  id: "calcout.sheet-prefix-reuse",
  owns: ["src/shared/engine/sheet-evaluator.ts#reusableState"],
  law: {
    statement:
      "For every generated late edit with unchanged Display Settings and an accurate dirty Line, evaluation reuses at least one unchanged Line and resumes at or before the edit.",
    authority:
      "Local maintainer decision, 2026-12-04. tests/fixtures/evaluate-sheet.test.ts, incremental evaluation reuses the unchanged prefix.",
    limits:
      "An existing cache, a nonempty unchanged prefix, and a correctly reported dirty Line. The restart offset may vary within the prefix.",
  },
  histories: {
    arbitrary: fc.record({
      prefix: fc.array(lines, { minLength: 1, maxLength: 12 }),
      suffix: fc.array(lines, { maxLength: 4 }),
      moneyMode: fc.boolean(),
    }),
    runs: 100,
    fixedSeeds: [1204],
    states: ["one reusable Line"],
    constructed: [
      {
        name: "one reusable Line",
        enters: ["one reusable Line"],
        build: (history) => ({ ...history, prefix: history.prefix.slice(0, 1) }),
      },
    ],
  },
  reached: ({ prefix }) => (prefix.length === 1 ? ["one reusable Line"] : []),
  model: ({ prefix }) => prefix.length,
  driver({ prefix, suffix, moneyMode }, observe) {
    try {
      const settings = { moneyMode };
      const before = evaluateSheetIncrementally(
        [...prefix, "2 + 0", ...suffix].join("\n"),
        undefined,
        0,
        settings,
      );
      const after = evaluateSheetIncrementally(
        [...prefix, "3 + 0", ...suffix].join("\n"),
        before,
        prefix.length,
        settings,
      );
      observe(restartCheckpoint, after.evaluatedFrom);
    } catch (error) {
      observe(errorCheckpoint, error instanceof Error ? error.message : String(error));
    }
  },
  check(_history, observations, prefixLength) {
    const error = observations.find(({ checkpoint }) => checkpoint === errorCheckpoint);
    const restart = observations.find(({ checkpoint }) => checkpoint === restartCheckpoint)?.value;
    const reused =
      typeof restart === "number" &&
      Number.isInteger(restart) &&
      restart >= 1 &&
      restart <= prefixLength;
    return (
      differs(errorCheckpoint, reuseLaw, error?.value, undefined) ??
      differs(
        restartCheckpoint,
        reuseLaw,
        reused,
        true,
        `expected an offset from 1 to ${prefixLength}, got ${String(restart)}`,
      ) ??
      pass
    );
  },
  calibrations: [
    {
      name: "a late edit restarts at the top",
      law: reuseLaw,
      history: { constructed: "one reusable Line" },
      corrupt: () => [{ checkpoint: restartCheckpoint, value: 0 }],
    },
  ],
});
