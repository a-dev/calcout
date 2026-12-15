import { Effect } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  createPlainShareLink,
  createSecretShareLink,
  decryptSecretShareLink,
  isSharePasswordValid,
  readShareLink,
  ShareCryptoUnavailableError,
  ShareLinkAuthenticationError,
  ShareLinkMalformedError,
  ShareLinkTooLongError,
  SharePasswordTooShortError,
} from "./share-link";
import { createSheet, serializeExportFile } from "./sheet";

const origin = "https://example.test";
const root = `${origin}/calcout/`;

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("share links", () => {
  it("copies one Sheet to a clean link and imports it with fresh identities", () => {
    vi.stubEnv("BASE_URL", "/calcout/");
    const sheet = {
      ...createSheet("月 🧮\nπ = 3.14"),
      title: "თბილისი <budget>",
      display: { moneyMode: true },
    };

    const link = createPlainShareLink({ sheet, origin: `${origin}/old?query#secret=v1.AA` });
    expect(link).toMatch(/^https:\/\/example\.test\/calcout\/#sheet=v1\.[A-Za-z0-9_-]+$/);
    const result = readShareLink(link);
    expect(result).toMatchObject({
      kind: "plain",
      sheet: {
        title: sheet.title,
        display: sheet.display,
        lines: [{ text: "月 🧮" }, { text: "π = 3.14" }],
      },
    });
    if (result.kind !== "plain") throw new Error("Expected a plain link");
    expect(result.sheet.id).not.toBe(sheet.id);
    expect(result.sheet.lines.map((line) => line.id)).not.toEqual(
      sheet.lines.map((line) => line.id),
    );
  });

  it("round-trips an empty Sheet without reusing its identity", () => {
    vi.stubEnv("BASE_URL", "/calcout/");
    const sheet = createSheet("");
    const result = readShareLink(createPlainShareLink({ sheet, origin }));
    expect(result.kind).toBe("plain");
    if (result.kind !== "plain") throw new Error("Expected a plain link");
    expect(result.sheet.lines.map(({ text }) => text)).toEqual([""]);
    expect(result.sheet.id).not.toBe(sheet.id);
  });

  it("accepts canonical binary framing for a protected link", () => {
    const bytes = new Uint8Array(45).fill(255);
    const payload = Buffer.from(bytes).toString("base64url");
    expect(readShareLink(`${root}#secret=v1.${payload}`)).toEqual({ kind: "secret", bytes });
  });

  it.each([
    "sheet=v1.",
    "sheet=v1._w",
    "secret=v1.A",
    "secret=v1._w==",
    "secret=v1._x",
    "secret=v1._-4",
    "secret=v2.AA",
    "secret=v1.AA&sheet=v1.AA",
    "help&sheet=v1.AA",
  ])("rejects %s", (fragment) => {
    expect(readShareLink(`${root}#${fragment}`)).toEqual({ kind: "invalid" });
  });

  it("rejects valid JSON files containing more than one Sheet", () => {
    const file = serializeExportFile([createSheet(), createSheet()]);
    const payload = Buffer.from(JSON.stringify(file)).toString("base64url");
    expect(readShareLink(`${root}#sheet=v1.${payload}`)).toEqual({ kind: "invalid" });
  });

  it("checks the absolute URL length on send and receive", () => {
    expect(() => createPlainShareLink({ sheet: createSheet("🧮".repeat(400)), origin })).toThrow(
      ShareLinkTooLongError,
    );
    const link = createPlainShareLink({ sheet: createSheet(), origin });
    const url = new URL(link);
    url.search = "a".repeat(2_000);
    expect(readShareLink(url.href)).toEqual({ kind: "oversized" });
    url.hash = "help";
    expect(readShareLink(url.href)).toEqual({ kind: "unrelated" });
  });
});

describe("protected share links", () => {
  const password = `  ${"🧮".repeat(13)}`;

  it("counts Unicode code points and accepts spaces as entered", () => {
    expect(isSharePasswordValid(password)).toBe(true);
    expect(isSharePasswordValid("🧮".repeat(14))).toBe(false);
  });

  it("round-trips a protected Sheet and uses fresh salt and nonce", async () => {
    const sheet = { ...createSheet("月 🧮\nπ = 3.14"), title: "თბილისი" };
    const [first, second] = await Promise.all([
      Effect.runPromise(createSecretShareLink({ sheet, origin, password })).then(readShareLink),
      Effect.runPromise(createSecretShareLink({ sheet, origin, password })).then(readShareLink),
    ]);
    if (first.kind !== "secret" || second.kind !== "secret") {
      throw new Error("Expected protected links");
    }
    expect(first.bytes.subarray(0, 16)).not.toEqual(second.bytes.subarray(0, 16));
    expect(first.bytes.subarray(16, 28)).not.toEqual(second.bytes.subarray(16, 28));

    const decrypted = await Effect.runPromise(
      decryptSecretShareLink({ bytes: first.bytes, password }),
    );
    expect(decrypted).toMatchObject({
      title: sheet.title,
      lines: [{ text: "月 🧮" }, { text: "π = 3.14" }],
    });
    expect(decrypted.id).not.toBe(sheet.id);
    expect(decrypted.lines.map((line) => line.id)).not.toEqual(sheet.lines.map((line) => line.id));

    const changedBytes = first.bytes.slice();
    changedBytes.fill(255 - (changedBytes.at(-1) ?? 0), -1);
    await Promise.all([
      expect(
        Effect.runPromise(
          decryptSecretShareLink({ bytes: first.bytes, password: password.trim() }),
        ),
      ).rejects.toBeInstanceOf(ShareLinkAuthenticationError),
      expect(
        Effect.runPromise(decryptSecretShareLink({ bytes: changedBytes, password })),
      ).rejects.toBeInstanceOf(ShareLinkAuthenticationError),
    ]);
  });

  it("checks password length and URL budget before using Web Crypto", async () => {
    const sheet = createSheet();
    const oversized = createSheet("🧮".repeat(400));
    vi.stubGlobal("crypto", undefined);
    await expect(
      Effect.runPromise(createSecretShareLink({ sheet, origin, password: "short" })),
    ).rejects.toThrow("Use at least 15 characters.");
    await expect(
      Effect.runPromise(createSecretShareLink({ sheet: oversized, origin, password })),
    ).rejects.toBeInstanceOf(ShareLinkTooLongError);
    await expect(
      Effect.runPromise(createSecretShareLink({ sheet, origin, password })),
    ).rejects.toBeInstanceOf(ShareCryptoUnavailableError);
    await expect(
      Effect.runPromise(decryptSecretShareLink({ bytes: new Uint8Array(44), password })),
    ).rejects.toThrow("The protected share link is incomplete.");
    await expect(
      Effect.runPromise(decryptSecretShareLink({ bytes: new Uint8Array(45), password })),
    ).rejects.toBeInstanceOf(ShareCryptoUnavailableError);
  });

  it("fails a short password with SharePasswordTooShort", async () => {
    const error = await Effect.runPromise(
      Effect.flip(createSecretShareLink({ sheet: createSheet(), origin, password: "short" })),
    );
    expect(error).toBeInstanceOf(SharePasswordTooShortError);
  });

  it("fails an incomplete payload with ShareLinkMalformed", async () => {
    const error = await Effect.runPromise(
      Effect.flip(decryptSecretShareLink({ bytes: new Uint8Array(44), password })),
    );
    expect(error).toBeInstanceOf(ShareLinkMalformedError);
  });

  it("fails a payload that decrypts to no Sheet with ShareLinkMalformed", async () => {
    vi.spyOn(crypto.subtle, "decrypt").mockResolvedValueOnce(
      new TextEncoder().encode("not json").buffer,
    );
    const error = await Effect.runPromise(
      Effect.flip(decryptSecretShareLink({ bytes: new Uint8Array(45), password })),
    );
    expect(error).toBeInstanceOf(ShareLinkMalformedError);
    expect((error as ShareLinkMalformedError).cause).toBeInstanceOf(SyntaxError);
  });
});
