import { deflateSync, inflateSync } from "fflate";

import { createSheet, SHEET_FONT_SIZE, sheetFontSize, sheetSource, type Sheet } from "./sheet";

// The fragment digit carries both flags. Protected links encrypt it with the snapshot.
const DEFLATED = 1;
const HAS_SETTINGS = 2;
const MAX_BYTES = 256 * 1024;
const MAX_LINES = 10_000;

export function encodeSnapshot(sheet: Sheet) {
  if (sheet.lines.length > MAX_LINES) return null;
  const source = sheetSource(sheet);
  const flags = Number(sheet.display.moneyMode) + (sheet.display.lineNumbers ? 2 : 0);
  const size = sheetFontSize(sheet.display);
  const settings = sheet.title !== null || flags !== 0 || size !== SHEET_FONT_SIZE.default;
  const text = settings ? JSON.stringify([source, sheet.title, flags, size]) : source;
  const bytes = new TextEncoder().encode(text);
  if (bytes.length > MAX_BYTES) return null;
  const mode = settings ? HAS_SETTINGS : 0;
  const compressed = deflateSync(bytes, { level: 9 });
  return compressed.length < bytes.length
    ? { mode: mode | DEFLATED, bytes: compressed }
    : { mode, bytes };
}

export function decodeSnapshot(mode: number | undefined, bytes: Uint8Array): Sheet {
  if (mode === undefined || mode < 0 || mode > 3) throw new Error("Invalid snapshot mode.");
  if (mode & DEFLATED) {
    if (!bytes.length) throw new Error("Missing compressed data.");
    // An extra byte distinguishes a full buffer from truncated oversized output.
    bytes = inflateSync(bytes, { out: new Uint8Array(MAX_BYTES + 1) });
  }
  if (bytes.length > MAX_BYTES) throw new Error("Snapshot too large.");
  const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  const data: unknown =
    mode & HAS_SETTINGS ? JSON.parse(text) : [text, null, 0, SHEET_FONT_SIZE.default];
  if (!Array.isArray(data) || data.length !== 4) throw new Error("Invalid snapshot.");
  const [source, title, flags, size] = data;
  if (
    typeof source !== "string" ||
    (title !== null && typeof title !== "string") ||
    !Number.isInteger(flags) ||
    flags < 0 ||
    flags > 3 ||
    !Number.isInteger(size) ||
    size < SHEET_FONT_SIZE.min ||
    size > SHEET_FONT_SIZE.max
  ) {
    throw new Error("Invalid Sheet settings.");
  }
  if (source.split("\n", MAX_LINES + 1).length > MAX_LINES) throw new Error("Too many Lines.");
  const sheet = createSheet(source);
  sheet.title = title;
  sheet.display.moneyMode = Boolean(flags & 1);
  if (flags & 2) sheet.display.lineNumbers = true;
  if (size !== SHEET_FONT_SIZE.default) sheet.display.fontSize = size;
  return sheet;
}
