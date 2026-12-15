import { ChangeSet, Text } from "@codemirror/state";
import { describe, expect, test } from "vitest";

import {
  createSheet,
  derivedTitle,
  duplicateSheet,
  serializeSheet,
  sheetSource,
  withLineIdentities,
} from "../../src/entities/sheet";
import { preserveLineIdentities } from "../../src/views/sheet-editor/lib/line-identity";

describe("Sheet record", () => {
  test("stores identified Lines and never serializes derived Results", () => {
    const sheet = createSheet("Rent: 1200\nRent * 2", "2026-07-27T00:00:00.000Z");
    sheet.display.moneyMode = true;
    expect(sheet.lines).toHaveLength(2);
    expect(new Set(sheet.lines.map((line) => line.id)).size).toBe(2);
    const serialized = serializeSheet(sheet);
    expect(JSON.stringify(serialized)).not.toContain("result");
    expect(serialized.display).toEqual({ moneyMode: true });
  });

  test("derives titles and gives copied Lines fresh identities", () => {
    const sheet = createSheet("Trip plan");
    const copy = duplicateSheet(sheet);
    expect(derivedTitle(sheet)).toBe("Trip plan");
    expect(copy.id).not.toBe(sheet.id);
    expect(copy.lines[0]?.id).not.toBe(sheet.lines[0]?.id);
  });

  test("retains an existing Line id for an in-place edit", () => {
    const sheet = createSheet("one\ntwo");
    const changed = withLineIdentities(sheet, [
      { ...sheet.lines[0]!, text: "one edited" },
      sheet.lines[1]!,
    ]);
    expect(changed.lines.map((line) => line.id)).toEqual(sheet.lines.map((line) => line.id));
    expect(sheetSource(changed)).toBe("one edited\ntwo");
  });

  test("preserves unknown Sheet fields", () => {
    const sheet = createSheet("Rent: 1200");
    sheet.futureDisplaySetting = { precision: 4 };
    expect(serializeSheet(sheet).futureDisplaySetting).toEqual({ precision: 4 });
  });

  test("derives Line identities from CodeMirror changes, never a text diff", () => {
    const sheet = createSheet("one\ntwo\ntwo\nfour");
    const apply = (changes: ChangeSet) => {
      const before = Text.of(sheet.lines.map((line) => line.text));
      return preserveLineIdentities(sheet.lines, before, changes.apply(before), changes);
    };

    const typed = apply(ChangeSet.of({ from: 1, insert: "!" }, 16));
    expect(typed.map((line) => line.id)).toEqual(sheet.lines.map((line) => line.id));

    const split = apply(ChangeSet.of({ from: 1, insert: "\nnew" }, 16));
    expect(split[0]?.id).toBe(sheet.lines[0]?.id);
    expect(split[1]?.id).not.toBe(sheet.lines[0]?.id);
    expect(split[2]?.id).toBe(sheet.lines[1]?.id);

    const joined = apply(ChangeSet.of({ from: 3, to: 4 }, 16));
    expect(joined[0]?.id).toBe(sheet.lines[0]?.id);
    expect(joined[1]?.id).toBe(sheet.lines[2]?.id);

    const pasted = apply(ChangeSet.of({ from: 4, insert: "a\nb\nc\n" }, 16));
    expect(pasted.slice(1, 4).map((line) => line.id)).not.toContain(sheet.lines[1]?.id);
    expect(pasted[4]?.id).toBe(sheet.lines[1]?.id);

    const selectedDelete = apply(ChangeSet.of({ from: 1, to: 12 }, 16));
    expect(selectedDelete[0]?.id).toBe(sheet.lines[0]?.id);
    expect(selectedDelete.map((line) => line.id)).not.toContain(sheet.lines[1]?.id);
    expect(selectedDelete.map((line) => line.id)).not.toContain(sheet.lines[2]?.id);
  });
});
