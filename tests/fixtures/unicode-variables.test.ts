import { expect, test } from "vitest";

import { evaluateSheet, semanticTokens } from "../../src/shared/engine";

test.each(["яplusя", "яplus", "plusя", "𐐀", "𐐀plus𐐀"])("recognizes %s as one Variable", (name) => {
  expect(evaluateSheet(`${name} = 3\n${name} + 2`).results).toEqual([null, "5"]);
});

test("keeps UTF-16 offsets after an astral letter", () => {
  expect(semanticTokens("𐐀 + 2")).toEqual([
    { kind: "variableReference", from: 0, to: 2 },
    { kind: "operator", from: 3, to: 4 },
    { kind: "number", from: 5, to: 6 },
  ]);
});
