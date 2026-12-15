import type { DisplaySettings } from "../../shared/engine";
import { decodeEnvelopeShape, decodeSheetShape, isIsoTimestamp } from "./sheet-schema";

export const SHEET_SCHEMA = 1;
const EXPORT_FILE_EXTENSIONS_FIELD = "__calcoutExportFileExtensions";

export type ExportFile = {
  schema: number;
  exportedAt: string;
  sheets: Sheet[];
  [unknownField: string]: unknown;
};

export type SheetDisplay = Required<DisplaySettings> & { lineNumbers?: boolean; fontSize?: number };

export const SHEET_FONT_SIZE = { min: 9, max: 32, default: 18 } as const;

export function sheetFontSize(display: SheetDisplay): number {
  return clampSheetFontSize(display.fontSize ?? SHEET_FONT_SIZE.default);
}

export function clampSheetFontSize(size: number): number {
  if (!Number.isFinite(size)) return SHEET_FONT_SIZE.default;
  return Math.min(SHEET_FONT_SIZE.max, Math.max(SHEET_FONT_SIZE.min, Math.round(size)));
}

export type Line = { id: string; text: string };
export type Sheet = {
  schema: number;
  id: string;
  title: string | null;
  createdAt: string;
  updatedAt: string;
  display: SheetDisplay;
  lines: Line[];
  [unknownField: string]: unknown;
};

function randomId(): string {
  return crypto.randomUUID();
}

export function createLineId(): string {
  return randomId().replaceAll("-", "").slice(0, 10);
}

export function createLine(text = ""): Line {
  return { id: createLineId(), text };
}

function nextUpdatedAt(previous: string, now: string): string {
  if (now > previous) return now;
  const parsed = Date.parse(previous);
  return Number.isNaN(parsed) ? now : new Date(parsed + 1).toISOString();
}

export function createSheet(source = "", now = new Date().toISOString()): Sheet {
  return {
    schema: SHEET_SCHEMA,
    id: randomId(),
    title: null,
    createdAt: now,
    updatedAt: now,
    display: { moneyMode: false },
    lines: source.split("\n").map(createLine),
  };
}

export function sheetSource(sheet: Sheet): string {
  return linesSource(sheet.lines);
}

export function linesSource(lines: readonly Line[]): string {
  return lines.map((line) => line.text).join("\n");
}

export function derivedTitle(sheet: Sheet): string {
  if (sheet.title !== null && sheet.title !== "") return sheet.title;
  return sheet.lines.find((line) => line.text.trim() !== "")?.text ?? "Untitled";
}

export function sheetHasContent(sheet: Sheet): boolean {
  return sheet.lines.some((line) => line.text.trim() !== "");
}

export function withLineIdentities(
  sheet: Sheet,
  lines: Line[],
  now = new Date().toISOString(),
): Sheet {
  return {
    ...sheet,
    updatedAt: nextUpdatedAt(sheet.updatedAt, now),
    lines,
  };
}

export function withTitle(
  sheet: Sheet,
  title: string | null,
  now = new Date().toISOString(),
): Sheet {
  return { ...sheet, title, updatedAt: nextUpdatedAt(sheet.updatedAt, now) };
}

export function withDisplaySettings(
  sheet: Sheet,
  display: SheetDisplay,
  now = new Date().toISOString(),
): Sheet {
  return { ...sheet, display, updatedAt: nextUpdatedAt(sheet.updatedAt, now) };
}

export function duplicateSheet(sheet: Sheet, now = new Date().toISOString()): Sheet {
  return {
    ...sheet,
    id: randomId(),
    title: `${derivedTitle(sheet)} copy`,
    createdAt: now,
    updatedAt: now,
    lines: sheet.lines.map((line) => ({ ...line, id: createLineId() })),
  };
}

export function serializeSheet(sheet: Sheet): Sheet {
  const {
    [EXPORT_FILE_EXTENSIONS_FIELD]: _extensions,
    result: _result,
    results: _results,
    ...record
  } = sheet;
  return structuredClone({
    ...record,
    createdAt: normalizeExportTimestamp(record.createdAt),
    updatedAt: normalizeExportTimestamp(record.updatedAt),
  });
}

function normalizeExportTimestamp(value: string): string {
  if (isIsoTimestamp(value)) return value;
  const date = /^(\d{4}-\d{2}-\d{2})/u.exec(value)?.[1];
  if (date && !isIsoTimestamp(`${date}T00:00:00Z`)) return value;

  const time = Date.parse(value);
  return Number.isNaN(time) ? value : new Date(time).toISOString();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function schemaError(schema: unknown, subject: string): string | null {
  if (!Number.isInteger(schema) || typeof schema !== "number")
    return `${subject} schema must be an integer.`;
  if (isSchemaNewer(schema))
    return `${subject} uses schema ${schema}, but this version of Calcout can read up to schema ${SHEET_SCHEMA}. Update Calcout and try again.`;
  return null;
}

export function isSchemaNewer(schema: unknown): boolean {
  return typeof schema === "number" && Number.isInteger(schema) && schema > SHEET_SCHEMA;
}

export function assertReadableSchema(schema: unknown, subject: string): void {
  const message = schemaError(schema, subject);
  if (message !== null) throw new Error(message);
}

function invalidSheet(index: number, message: string): never {
  throw new Error(`Sheet ${index + 1}: ${message}`);
}

function readSheetRecord(
  value: Record<string, unknown>,
  invalid: (message: string) => never,
  requireParseableTimestamps: boolean,
): Sheet {
  const decoded = decodeSheetShape(value, requireParseableTimestamps);
  if (!decoded.ok) return invalid(decoded.message);
  return { ...decoded.value, schema: SHEET_SCHEMA };
}

function readSheet(value: unknown, index: number): Sheet {
  if (!isRecord(value)) invalidSheet(index, "must be an object.");
  try {
    assertReadableSchema(value.schema, `Sheet ${index + 1}`);
  } catch (error) {
    const message = error instanceof Error ? error.message : "has an unreadable schema.";
    invalidSheet(index, message.replace(new RegExp(`^Sheet ${index + 1}\\s*:?[ ]*`, "u"), ""));
  }
  return readSheetRecord(value, (message) => invalidSheet(index, message), true);
}

export function readStoredSheet(
  value: unknown,
): { kind: "newer-schema" } | { kind: "malformed" } | { kind: "readable"; sheet: Sheet } {
  if (!isRecord(value)) return { kind: "malformed" };
  if (isSchemaNewer(value.schema)) return { kind: "newer-schema" };
  if (!Number.isInteger(value.schema)) return { kind: "malformed" };
  try {
    const sheet = readSheetRecord(
      value,
      (message) => {
        throw new Error(message);
      },
      false,
    );
    return { kind: "readable", sheet };
  } catch {
    return { kind: "malformed" };
  }
}

function exportFileExtensions(sheets: readonly Sheet[]): Record<string, unknown> {
  const extensions: Record<string, unknown> = {};
  for (const sheet of sheets) {
    const candidate = sheet[EXPORT_FILE_EXTENSIONS_FIELD];
    if (!isRecord(candidate)) continue;
    for (const [key, value] of Object.entries(candidate)) {
      if (!Object.hasOwn(extensions, key)) {
        Object.defineProperty(extensions, key, {
          value: structuredClone(value),
          enumerable: true,
          configurable: true,
          writable: true,
        });
      }
    }
  }
  return extensions;
}

export function serializeExportFile(
  sheets: readonly Sheet[],
  exportedAt = new Date().toISOString(),
): ExportFile {
  if (sheets.length === 0) throw new Error("An Export File must contain at least one Sheet.");
  return {
    ...exportFileExtensions(sheets),
    schema: SHEET_SCHEMA,
    exportedAt,
    sheets: sheets.map(serializeSheet),
  };
}

export function importExportFile(value: unknown, now = new Date().toISOString()): Sheet[] {
  if (!isRecord(value)) throw new Error("An Export File must be a JSON object.");
  assertReadableSchema(value.schema, "This Export File");
  const envelope = decodeEnvelopeShape(value);
  if (!envelope.ok) throw new Error(envelope.message);
  if (envelope.value.sheets.length === 0)
    throw new Error("An Export File must contain at least one Sheet.");
  if (envelope.value.sheets.length > 10_000)
    throw new Error("This Export File has more than 10,000 Sheets and was not imported.");

  const sheets = envelope.value.sheets.map(readSheet);
  const { schema: _schema, exportedAt: _exportedAt, sheets: _sheets, ...extensions } = value;
  const hasExtensions = Object.keys(extensions).length > 0;
  if (hasExtensions) {
    let extensionBytes: number;
    try {
      extensionBytes = new TextEncoder().encode(JSON.stringify(extensions)).byteLength;
    } catch {
      throw new Error("Export File extension fields must be JSON data.");
    }
    if (extensionBytes * sheets.length > 50 * 1024 * 1024)
      throw new Error("This Export File's extension fields would exceed the 50 MB import limit.");
  }
  const extensionCarrier = hasExtensions ? structuredClone(extensions) : {};
  return sheets.map((sheet) => ({
    ...sheet,
    id: randomId(),
    updatedAt: now,
    lines: sheet.lines.map((line) => ({ ...line, id: createLineId() })),
    [EXPORT_FILE_EXTENSIONS_FIELD]: extensionCarrier,
  }));
}
