import * as fc from "fast-check";
import { describe, expect, test } from "vitest";

import { importExportFile, readStoredSheet, serializeExportFile } from "../../src/entities/sheet";
import { decodeShareSnapshot, encodeShareSnapshot } from "../../src/entities/sheet/share-link";

const now = "2026-07-27T13:00:00.000Z";
const created = "2026-07-20T12:11:00.5+03:00";
const sheet = {
  schema: 1,
  id: "sheet",
  title: "Title",
  createdAt: created,
  updatedAt: created,
  display: { moneyMode: false },
  lines: [{ id: "line", text: "1 + 1" }],
};
const file = { schema: 1, exportedAt: now, sheets: [sheet] };

// JSON.parse creates own "__proto__" properties, which an object literal cannot.
const hostile = '"__proto__":{"polluted":true},"constructor":"mine"';
const hostileText = `{${hostile},"schema":1,"exportedAt":"${now}","sheets":[{${hostile},"schema":1,"id":"s","createdAt":"${now}","updatedAt":"${now}","display":{${hostile},"moneyMode":false},"lines":[{${hostile},"id":"l","text":"1"}]}]}`;

function ownHostileFields(value: object): unknown[] {
  return ["__proto__", "constructor"].map(
    (key) => Object.getOwnPropertyDescriptor(value, key)?.value,
  );
}

const expectedHostile = [{ polluted: true }, "mine"];

describe("Export File compatibility", () => {
  test("normalizes a missing or null Title to null", () => {
    const { title: _title, ...untitled } = sheet;
    const imported = importExportFile({
      ...file,
      sheets: [untitled, { ...sheet, title: null }],
    });
    expect(imported.map(({ title }) => title)).toEqual([null, null]);
  });

  test("keeps zoned createdAt text and replaces updatedAt", () => {
    expect(importExportFile(file, now)[0]).toMatchObject({
      createdAt: created,
      updatedAt: now,
    });
  });

  test("accepts older integer schemas and writes the current one", () => {
    const [imported] = importExportFile({
      ...file,
      schema: 0,
      sheets: [{ ...sheet, schema: 0 }],
    });
    expect(imported?.schema).toBe(1);
  });

  test("accepts exactly 10,000 Sheets", () => {
    expect(importExportFile({ ...file, sheets: Array(10_000).fill(sheet) })).toHaveLength(10_000);
  });

  test("keeps unknown Display Settings and Line fields", () => {
    const source = {
      ...sheet,
      display: { moneyMode: true, precision: 4 },
      lines: [{ id: "line", text: "1", note: { a: [1] } }],
    };
    const [exported] = serializeExportFile(importExportFile({ ...file, sheets: [source] })).sheets;
    expect(exported?.display).toEqual({ moneyMode: true, precision: 4 });
    expect(exported?.lines[0]).toMatchObject({ text: "1", note: { a: [1] } });
  });

  test("keeps __proto__ and constructor keys as own data without polluting prototypes", () => {
    const imported = importExportFile(JSON.parse(hostileText), now);
    const exported = serializeExportFile(imported, now);
    const [first] = imported;
    expect(ownHostileFields(first!.display)).toEqual(expectedHostile);
    expect(ownHostileFields(first!.lines[0]!)).toEqual(expectedHostile);
    expect(ownHostileFields(exported)).toEqual(expectedHostile);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  test("decodes a Share snapshot with the same normalization and unknown fields", () => {
    const { title: _title, ...untitled } = sheet;
    const bytes = new TextEncoder().encode(
      JSON.stringify({ ...file, sheets: [{ ...untitled, extra: 1 }] }),
    );
    expect(decodeShareSnapshot(bytes)).toMatchObject({ title: null, extra: 1 });
  });
});

describe("stored Sheet compatibility", () => {
  test.each<[string, unknown]>([
    ["a non-object", null],
    ["an array", []],
    ["a string schema", { ...sheet, schema: "1" }],
    ["a fractional schema", { ...sheet, schema: 1.5 }],
    ["a missing id", { ...sheet, id: undefined }],
    ["a numeric Title", { ...sheet, title: 1 }],
    ["a numeric timestamp", { ...sheet, createdAt: 1 }],
    ["a missing display", { ...sheet, display: undefined }],
    ["a malformed Line", { ...sheet, lines: [{ id: "line" }] }],
  ])("reports %s as malformed", (_name, record) => {
    expect(readStoredSheet(record)).toEqual({ kind: "malformed" });
  });

  test("checks for a newer schema before the shape", () => {
    expect(readStoredSheet({ schema: 2, lines: "new format" })).toEqual({
      kind: "newer-schema",
    });
  });

  test("round-trips local timestamps through Export Files and Share links", () => {
    const local = "2024-01-02T11:30:00";
    const record = { ...sheet, createdAt: local, updatedAt: local };
    expect(() => importExportFile({ ...file, sheets: [record] })).toThrow("createdAt");

    const stored = readStoredSheet(record);
    if (stored.kind !== "readable") throw new Error("Expected a readable Sheet");
    const utc = new Date(local).toISOString();
    const exported = serializeExportFile([stored.sheet], now);
    expect(exported.sheets[0]).toMatchObject({ createdAt: utc, updatedAt: utc });
    expect(importExportFile(exported)[0]?.createdAt).toBe(utc);
    expect(decodeShareSnapshot(encodeShareSnapshot(stored.sheet)).createdAt).toBe(utc);
  });

  test("accepts legacy timestamp strings and keeps identity", () => {
    const legacy = {
      ...sheet,
      schema: 0,
      createdAt: "legacy",
      updatedAt: "2025-11-08",
    };
    expect(readStoredSheet(legacy)).toEqual({
      kind: "readable",
      sheet: { ...legacy, schema: 1 },
    });
  });

  test("normalizes a missing Title and keeps unknown fields at every level", () => {
    const { title: _title, ...untitled } = sheet;
    const record = {
      ...untitled,
      extra: 1,
      display: { moneyMode: false, precision: 4 },
      lines: [{ id: "line", text: "1", note: true }],
    };
    expect(readStoredSheet(record)).toEqual({
      kind: "readable",
      sheet: { ...record, title: null },
    });
  });

  test("keeps hostile keys in Display Settings and Lines as own data", () => {
    const result = readStoredSheet(JSON.parse(hostileText).sheets[0]);
    if (result.kind !== "readable") throw new Error("Expected a readable Sheet");
    expect(ownHostileFields(result.sheet.display)).toEqual(expectedHostile);
    expect(ownHostileFields(result.sheet.lines[0]!)).toEqual(expectedHostile);
  });
});

describe("Schema decoder edge cases", () => {
  test("rejects the whole import when a later Sheet is malformed", () => {
    const broken = { ...sheet, lines: [{ id: "x" }] };
    expect(() => importExportFile({ ...file, sheets: [sheet, sheet, broken] }, now)).toThrow(
      "Sheet 3: Line 1 must have string id and text fields.",
    );
  });

  test("rejects a newer schema on a Sheet inside a current Export File", () => {
    expect(() => importExportFile({ ...file, sheets: [{ ...sheet, schema: 2 }] }, now)).toThrow(
      "Sheet 1: uses schema 2",
    );
  });

  test.each(["2026-07-20T12:11:00-05:30", "2026-07-20T12:11:00+14:00", "2024-02-29T00:00:00Z"])(
    "accepts the valid timestamp %s",
    (stamp) => {
      const [result] = importExportFile({ ...file, sheets: [{ ...sheet, createdAt: stamp }] }, now);
      expect(result!.createdAt).toBe(stamp);
    },
  );

  test.each(["2026-02-29T00:00:00Z", "2026-04-31T00:00:00Z", "2026-13-01T00:00:00Z"])(
    "rejects the invalid calendar date %s",
    (stamp) => {
      expect(() =>
        importExportFile({ ...file, sheets: [{ ...sheet, createdAt: stamp }] }, now),
      ).toThrow("Sheet 1: createdAt must be an ISO timestamp.");
    },
  );

  test("importing a serialized Export File keeps every field except ids and updatedAt", () => {
    const json = fc.jsonValue({ maxDepth: 2 });
    const extra = fc.dictionary(
      fc.string({ minLength: 1 }).filter((key) => !["id", "text", "moneyMode"].includes(key)),
      json,
      { maxKeys: 3 },
    );
    const line = fc.record({ id: fc.string(), text: fc.string() });
    const stamp = fc
      .date({
        min: new Date("1970-01-01"),
        max: new Date("2999-12-31"),
        noInvalidDate: true,
      })
      .map((date) => date.toISOString());
    const arbitrarySheet = fc.record({
      schema: fc.constant(1),
      id: fc.string(),
      title: fc.option(fc.string(), { nil: null }),
      createdAt: stamp,
      updatedAt: stamp,
      display: fc.tuple(extra, fc.boolean()).map(([rest, moneyMode]) => ({ ...rest, moneyMode })),
      lines: fc.array(
        fc.tuple(extra, line).map(([rest, fields]) => ({ ...rest, ...fields })),
        {
          maxLength: 4,
        },
      ),
    });
    fc.assert(
      fc.property(fc.array(arbitrarySheet, { minLength: 1, maxLength: 3 }), (sheets) => {
        const serialized = JSON.parse(JSON.stringify(serializeExportFile(sheets, now)));
        const imported = importExportFile(serialized, now);
        const strip = (value: (typeof imported)[number]) => {
          const {
            id: _id,
            updatedAt: _updatedAt,
            __calcoutExportFileExtensions: _x,
            ...rest
          } = value;
          return {
            ...rest,
            lines: value.lines.map(({ id: _lineId, ...l }) => l),
          };
        };
        const expected = serialized.sheets.map(strip);
        expect(imported.map(strip)).toEqual(expected);
      }),
      { numRuns: 200 },
    );
  });
});
