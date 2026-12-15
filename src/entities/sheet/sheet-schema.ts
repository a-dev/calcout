import { Result, Schema } from "effect";

import type { Line, Sheet } from "./sheet";

const Rest = [Schema.Record(Schema.String, Schema.Unknown)] as const;

const IsoTimestamp = Schema.String.pipe(Schema.refine(isIsoTimestamp));

const LineSchema = Schema.StructWithRest(
  Schema.Struct({ id: Schema.String, text: Schema.String }),
  Rest,
);

function sheetShape<T extends Schema.Codec<string, string>>(timestamp: T) {
  return Schema.StructWithRest(
    Schema.Struct({
      id: Schema.String,
      title: Schema.optionalKey(Schema.NullOr(Schema.String)),
      createdAt: timestamp,
      updatedAt: timestamp,
      display: Schema.StructWithRest(
        Schema.Struct({
          moneyMode: Schema.Boolean,
          lineNumbers: Schema.optionalKey(Schema.Boolean),
          fontSize: Schema.optionalKey(Schema.Number),
        }),
        Rest,
      ),
      lines: Schema.Array(LineSchema),
    }),
    Rest,
  );
}

const StrictSheet = sheetShape(IsoTimestamp);
const StoredSheet = sheetShape(Schema.String);

const EnvelopeSchema = Schema.StructWithRest(
  Schema.Struct({
    exportedAt: IsoTimestamp,
    sheets: Schema.Array(Schema.Unknown),
  }),
  Rest,
);

const decodeStrictSheet = Schema.decodeUnknownResult(StrictSheet);
const decodeStoredSheet = Schema.decodeUnknownResult(StoredSheet);
const decodeEnvelope = Schema.decodeUnknownResult(EnvelopeSchema);

type DecodedSheet = (typeof StrictSheet)["Type"];
type DecodedLine = (typeof LineSchema)["Type"];

type Assignable<From, To> = [From] extends [To] ? true : false;
// `Omit` drops the keys of a type that has an index signature. Remap the keys.
type Without<T, K extends PropertyKey> = {
  [P in keyof T as P extends K ? never : P]: T[P];
};
type Normalized = Without<DecodedSheet, "title" | "lines"> & {
  schema: number;
  title: string | null;
  lines: DecodedLine[];
};
const _sheetMatches: [
  Assignable<Normalized, Sheet>,
  Assignable<Without<Sheet, "display">, Without<Normalized, "display">>,
] = [true, true];
const _lineMatches: [Assignable<DecodedLine, Line>, Assignable<Line, DecodedLine>] = [true, true];
void _sheetMatches;
void _lineMatches;

const SHEET_MESSAGES: Record<string, string> = {
  id: "id must be a string.",
  title: "title must be a string or null.",
  createdAt: "createdAt must be an ISO timestamp.",
  updatedAt: "updatedAt must be an ISO timestamp.",
  display: "display.moneyMode must be a boolean.",
  lines: "lines must be an array.",
};

const ENVELOPE_MESSAGES: Record<string, string> = {
  exportedAt: "Export File exportedAt must be an ISO timestamp.",
  sheets: "Export File sheets must be an array.",
};

type Decoded<T> = { ok: true; value: T } | { ok: false; message: string };

function firstIssuePath(error: Schema.SchemaError): PropertyKey[] {
  const path: PropertyKey[] = [];
  let issue: unknown = error.issue;
  while (typeof issue === "object" && issue !== null) {
    const node = issue as {
      _tag: string;
      path?: PropertyKey[];
      issue?: unknown;
      issues?: unknown[];
    };
    if (node._tag === "Pointer" && node.path) path.push(...node.path);
    issue = node.issue ?? node.issues?.[0];
  }
  return path;
}

function sheetMessage(path: readonly PropertyKey[]): string {
  const [field, index] = path;
  if (field === "lines" && typeof index === "number")
    return `Line ${index + 1} must have string id and text fields.`;
  return SHEET_MESSAGES[String(field)] ?? "must be an object.";
}

export function decodeSheetShape(value: unknown, strict: boolean): Decoded<Sheet> {
  const result = (strict ? decodeStrictSheet : decodeStoredSheet)(value);
  if (Result.isFailure(result))
    return { ok: false, message: sheetMessage(firstIssuePath(result.failure)) };
  const sheet = result.success;
  return {
    ok: true,
    value: {
      ...sheet,
      schema: 0,
      title: sheet.title ?? null,
      lines: [...sheet.lines],
    },
  };
}

export function decodeEnvelopeShape(
  value: unknown,
): Decoded<{ exportedAt: string; sheets: readonly unknown[] }> {
  const result = decodeEnvelope(value);
  if (Result.isFailure(result)) {
    const [field] = firstIssuePath(result.failure);
    return {
      ok: false,
      message: ENVELOPE_MESSAGES[String(field)] ?? "An Export File must be a JSON object.",
    };
  }
  return { ok: true, value: result.success };
}

export function isIsoTimestamp(value: unknown): value is string {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/u.test(value)
  )
    return false;
  const [, year, month, day, hour, minute, second] =
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})/u.exec(value)!;
  const y = Number(year);
  const m = Number(month);
  const d = Number(day);
  const leapYear = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
  const daysInMonth = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
  return (
    m >= 1 &&
    m <= 12 &&
    daysInMonth !== undefined &&
    d >= 1 &&
    d <= daysInMonth &&
    Number(hour) <= 23 &&
    Number(minute) <= 59 &&
    Number(second) <= 59 &&
    !Number.isNaN(Date.parse(value))
  );
}
