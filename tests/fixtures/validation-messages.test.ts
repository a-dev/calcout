import { Effect } from "effect";
import { describe, expect, test } from "vitest";

import { createSheet, importExportFile, serializeExportFile } from "../../src/entities/sheet";
import {
  createSecretShareLink,
  decodeShareSnapshot,
  decryptSecretShareLink,
  ShareCryptoUnavailableError,
  ShareLinkAuthenticationError,
  ShareLinkTooLongError,
} from "../../src/entities/sheet/share-link";

const now = "2026-07-27T13:00:00.000Z";
const line = { id: "line", text: "1 + 1" };
const sheet = {
  schema: 1,
  id: "sheet",
  title: null,
  createdAt: now,
  updatedAt: now,
  display: { moneyMode: false },
  lines: [line],
};
const file = { schema: 1, exportedAt: now, sheets: [sheet] };
const newer =
  "uses schema 2, but this version of Calcout can read up to schema 1. Update Calcout and try again.";

function messageOf(action: () => unknown): string {
  try {
    action();
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error("Expected a failure");
}

const withSheet = (change: object) => ({ ...file, sheets: [{ ...sheet, ...change }] });

describe("Export File validation messages", () => {
  const cyclic: Record<string, unknown> = {};
  cyclic.self = cyclic;

  test.each<[unknown, string]>([
    [null, "An Export File must be a JSON object."],
    [[], "An Export File must be a JSON object."],
    [{ ...file, schema: "1" }, "This Export File schema must be an integer."],
    [{ ...file, schema: 1.5 }, "This Export File schema must be an integer."],
    [{ ...file, schema: 2 }, `This Export File ${newer}`],
    [{ ...file, exportedAt: 1 }, "Export File exportedAt must be an ISO timestamp."],
    [{ ...file, sheets: {} }, "Export File sheets must be an array."],
    [{ ...file, sheets: [] }, "An Export File must contain at least one Sheet."],
    [
      { ...file, sheets: Array(10_001).fill(sheet) },
      "This Export File has more than 10,000 Sheets and was not imported.",
    ],
    [{ ...file, extra: cyclic }, "Export File extension fields must be JSON data."],
    [{ ...file, extra: 1n }, "Export File extension fields must be JSON data."],
    [
      { ...file, extra: "x".repeat(50 * 1024 * 1024) },
      "This Export File's extension fields would exceed the 50 MB import limit.",
    ],
    [{ ...file, sheets: [null] }, "Sheet 1: must be an object."],
    [withSheet({ schema: undefined }), "Sheet 1: schema must be an integer."],
    [withSheet({ schema: 2 }), `Sheet 1: ${newer}`],
    [withSheet({ id: 1 }), "Sheet 1: id must be a string."],
    [withSheet({ title: 1 }), "Sheet 1: title must be a string or null."],
    [withSheet({ createdAt: "2026-07-27" }), "Sheet 1: createdAt must be an ISO timestamp."],
    [withSheet({ updatedAt: 1 }), "Sheet 1: updatedAt must be an ISO timestamp."],
    [withSheet({ display: null }), "Sheet 1: display.moneyMode must be a boolean."],
    [withSheet({ display: {} }), "Sheet 1: display.moneyMode must be a boolean."],
    [withSheet({ lines: "no" }), "Sheet 1: lines must be an array."],
    [withSheet({ lines: [null] }), "Sheet 1: Line 1 must have string id and text fields."],
    [
      { ...file, sheets: [sheet, sheet, { ...sheet, lines: [line, { id: "x" }] }] },
      "Sheet 3: Line 2 must have string id and text fields.",
    ],
    [withSheet({ lines: Array(1) }), "Sheet 1: Line 1 must have string id and text fields."],
  ])("case %#: %s", (input, message) => {
    expect(messageOf(() => importExportFile(input, now))).toBe(message);
  });

  test("reports only the first failure, in reader order", () => {
    const broken = { schema: 1, id: 1, title: 1, createdAt: 1, display: null, lines: null };
    expect(messageOf(() => importExportFile({ ...file, sheets: [broken, null] }))).toBe(
      "Sheet 1: id must be a string.",
    );
    expect(messageOf(() => importExportFile({ schema: 2, exportedAt: 1, sheets: 1 }))).toBe(
      `This Export File ${newer}`,
    );
  });

  test("refuses to serialize no Sheets", () => {
    expect(messageOf(() => serializeExportFile([]))).toBe(
      "An Export File must contain at least one Sheet.",
    );
  });
});

describe("Share link messages", () => {
  const encode = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));

  test.each([null, {}, { ...file, sheets: [] }, { ...file, sheets: [sheet, sheet] }])(
    "requires exactly one Sheet (case %#)",
    (value) => {
      expect(messageOf(() => decodeShareSnapshot(encode(value)))).toBe(
        "A share link must contain exactly one Sheet.",
      );
    },
  );

  test("passes importer messages through", () => {
    expect(messageOf(() => decodeShareSnapshot(encode(withSheet({ id: 1 }))))).toBe(
      "Sheet 1: id must be a string.",
    );
  });

  test("keeps the protected link and error class messages", async () => {
    await expect(
      Effect.runPromise(
        createSecretShareLink({
          sheet: createSheet(),
          origin: "https://a.test",
          password: "short",
        }),
      ),
    ).rejects.toHaveProperty("message", "Use at least 15 characters.");
    await expect(
      Effect.runPromise(decryptSecretShareLink({ bytes: new Uint8Array(44), password: "" })),
    ).rejects.toHaveProperty("message", "The protected share link is incomplete.");
    expect(new ShareLinkTooLongError().message).toBe("This Sheet is too large to share by link.");
    expect(new ShareCryptoUnavailableError().message).toBe(
      "Protected links require Web Crypto in a secure browser context.",
    );
    expect(new ShareLinkAuthenticationError().message).toBe(
      "That password didn’t unlock this Sheet. Check the password or ask for a new link.",
    );
  });
});
