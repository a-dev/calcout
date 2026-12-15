import { readFile } from "node:fs/promises";

import { describe, expect, test } from "vitest";

import {
  createSheet,
  importExportFile,
  serializeExportFile,
  type ExportFile,
} from "../../src/entities/sheet";
import { evaluateSheet } from "../../src/shared/engine";

const importedAt = "2026-07-27T13:00:00.000Z";
const exampleUrl = new URL("./export-files/format-example.calcout.json", import.meta.url);

async function formatExample(): Promise<ExportFile> {
  return JSON.parse(await readFile(exampleUrl, "utf8")) as ExportFile;
}

function portableContent(file: ExportFile): Record<string, unknown> {
  const { exportedAt: _exportedAt, sheets, ...envelope } = file;
  return {
    ...envelope,
    sheets: sheets.map((sheet) => {
      const { id: _id, updatedAt: _updatedAt, lines, ...record } = sheet;
      return {
        ...record,
        lines: lines.map(({ id: _lineId, ...line }) => line),
      };
    }),
  };
}

describe("Export File fixtures", () => {
  test("imports the documented fixture with new identities and a predictable ordering timestamp", async () => {
    const file = await formatExample();
    const sheet = importExportFile(file, importedAt)[0]!;

    expect(sheet).toMatchObject({
      schema: 1,
      title: null,
      createdAt: "2026-07-20T09:11:00.000Z",
      updatedAt: importedAt,
      display: { moneyMode: false },
      lines: [{ text: "milk: 3.50" }, { text: "bread: 2.20" }, { text: "total" }],
    });
    expect(sheet.id).not.toBe(file.sheets[0]?.id);
    expect(sheet.lines.map((line) => line.id)).not.toEqual(
      file.sheets[0]?.lines.map((line) => line.id),
    );
  });

  test("refuses an empty Export File and preserves title intent, display settings, unicode, and no Results", () => {
    expect(() => serializeExportFile([], importedAt)).toThrow("at least one Sheet");
    expect(() => importExportFile({ schema: 1, exportedAt: importedAt, sheets: [] })).toThrow(
      "at least one Sheet",
    );

    const sheet = createSheet("💶 café <script>alert(1)</script>", "2026-07-20T09:00:00.000Z");
    sheet.title = "Расходы 🧮";
    sheet.display.moneyMode = true;
    sheet.result = "stale";
    const file = serializeExportFile([sheet], importedAt);
    expect(file.sheets[0]).toMatchObject({
      title: "Расходы 🧮",
      display: { moneyMode: true },
      lines: [{ text: "💶 café <script>alert(1)</script>" }],
    });
    expect(JSON.stringify(file)).not.toContain("stale");
    expect(Object.keys(file.sheets[0]!.display)).not.toContain("theme");

    const zeroLineSheet = importExportFile(
      {
        schema: 1,
        exportedAt: importedAt,
        sheets: [
          {
            schema: 1,
            id: "zero-lines",
            title: null,
            createdAt: importedAt,
            updatedAt: importedAt,
            display: { moneyMode: false },
            lines: [],
          },
        ],
      },
      importedAt,
    )[0]!;
    expect(zeroLineSheet.lines).toEqual([]);
  });

  test("keeps unknown envelope and Sheet fields through import and re-export", () => {
    const source: ExportFile = {
      schema: 1,
      exportedAt: "2026-07-27T12:00:00.000Z",
      futureEnvelope: { author: "other tool", enabled: true },
      sheets: [
        {
          schema: 1,
          id: "sender-sheet",
          title: "Future fields",
          createdAt: "2026-07-20T09:00:00.000Z",
          updatedAt: "2026-07-20T09:00:00.000Z",
          display: { moneyMode: false },
          lines: [{ id: "sender-line", text: "2 + 2" }],
          futureDisplaySetting: { precision: 4 },
        },
      ],
    };

    const imported = importExportFile(source, importedAt)[0]!;
    const reexported = serializeExportFile([structuredClone(imported)], "2026-07-27T14:00:00.000Z");
    expect(reexported.futureEnvelope).toEqual({ author: "other tool", enabled: true });
    expect(reexported.sheets[0]?.futureDisplaySetting).toEqual({ precision: 4 });
    expect(portableContent(reexported)).toEqual(portableContent(source));
  });

  test("uses the first Sheet's envelope values on Library export and bounds metadata expansion", () => {
    const first = importExportFile(
      { schema: 1, exportedAt: importedAt, author: "first", sheets: [createSheet("one")] },
      importedAt,
    )[0]!;
    const second = importExportFile(
      { schema: 1, exportedAt: importedAt, author: "second", sheets: [createSheet("two")] },
      importedAt,
    )[0]!;
    expect(serializeExportFile([first, second], importedAt).author).toBe("first");

    const repeatedEnvelope = {
      schema: 1,
      exportedAt: importedAt,
      metadata: "x".repeat(26 * 1024 * 1024),
      sheets: [createSheet("one"), createSheet("two")],
    };
    expect(() => importExportFile(repeatedEnvelope, importedAt)).toThrow("50 MB import limit");
  });

  test("exports an existing local extension carrier as envelope metadata", () => {
    const legacy = {
      ...createSheet("legacy local data"),
      __calcoutExportFileExtensions: { legacyTool: { preserved: true } },
    };
    const exported = serializeExportFile([legacy], importedAt);
    expect(exported.legacyTool).toEqual({ preserved: true });
    expect(exported.sheets[0]).not.toHaveProperty("__calcoutExportFileExtensions");
  });

  test("accepts zoned ISO date-times and rejects parser extensions and invalid calendar dates", () => {
    const sheet = createSheet("valid", "2026-07-20T12:11:00+03:00");
    const base = { schema: 1, exportedAt: importedAt, sheets: [sheet] };
    expect(importExportFile(base, importedAt)).toHaveLength(1);
    for (const timestamp of ["July 20, 2026", "2026-07-20", "2026-02-30T09:11:00Z"]) {
      expect(() => importExportFile({ ...base, exportedAt: timestamp }, importedAt)).toThrow(
        "exportedAt must be an ISO timestamp",
      );
    }
    expect(() =>
      importExportFile({ ...base, sheets: [{ ...sheet, createdAt: "2026-07-20" }] }),
    ).toThrow("createdAt must be an ISO timestamp");
    expect(() =>
      importExportFile({ ...base, sheets: [{ ...sheet, updatedAt: "2026-02-30T09:11:00Z" }] }),
    ).toThrow("updatedAt must be an ISO timestamp");
  });

  test("normalizes export timestamps without changing the original Sheet or repairing malformed values", () => {
    const sheet = createSheet("legacy", "2025-11-08");
    sheet.updatedAt = "2025-02-29";

    const file = serializeExportFile([sheet], importedAt);

    expect(file.sheets[0]).toMatchObject({
      createdAt: "2025-11-08T00:00:00.000Z",
      updatedAt: "2025-02-29",
    });
    expect(sheet).toMatchObject({ createdAt: "2025-11-08", updatedAt: "2025-02-29" });
    expect(() => importExportFile(file, importedAt)).toThrow("updatedAt must be an ISO timestamp");
  });

  test("rejects a future schema and malformed or hostile shapes before producing Sheets", () => {
    expect(() => importExportFile({ schema: 2, exportedAt: importedAt, sheets: [] })).toThrow(
      "schema 2",
    );
    expect(() => importExportFile({ schema: 1, exportedAt: importedAt, sheets: [null] })).toThrow(
      "Sheet 1: must be an object.",
    );
    expect(() =>
      importExportFile({
        schema: 1,
        exportedAt: importedAt,
        sheets: [{ ...createSheet("new"), schema: 2 }],
      }),
    ).toThrow("Sheet 1: uses schema 2");
    expect(() => importExportFile({ schema: 1, exportedAt: importedAt, sheets: "no" })).toThrow(
      "sheets must be an array",
    );
    expect(() => JSON.parse("{not json")).toThrow("Expected property name or '}'");
  });

  test("handles collision-shaped sender ids additively and refuses an oversized Sheet count", () => {
    const existing = createSheet("keep me", importedAt);
    const source: ExportFile = {
      schema: 1,
      exportedAt: importedAt,
      sheets: [
        {
          ...existing,
          lines: existing.lines.map((line) => ({ ...line })),
        },
      ],
    };
    const imported = importExportFile(source, importedAt)[0]!;
    expect(imported.id).not.toBe(existing.id);
    expect(imported.title).toBe(existing.title);
    expect(imported.lines[0]?.id).not.toBe(existing.lines[0]?.id);
    expect(() =>
      importExportFile({ schema: 1, exportedAt: importedAt, sheets: Array(10_001).fill(null) }),
    ).toThrow("more than 10,000 Sheets");
  });

  test("an imported hostile expression reaches the ordinary local evaluator", () => {
    const sheet = importExportFile(
      {
        schema: 1,
        exportedAt: importedAt,
        sheets: [
          {
            schema: 1,
            id: "hostile-expression",
            title: null,
            createdAt: importedAt,
            updatedAt: importedAt,
            display: { moneyMode: false },
            lines: [{ id: "sender-line", text: "alert(1)" }],
          },
        ],
      },
      importedAt,
    )[0]!;
    const evaluation = evaluateSheet(sheet.lines.map((line) => line.text).join("\n"));
    expect(evaluation.results).toEqual([null]);
    expect(evaluation.diagnostics).toHaveLength(1);
  });
});
