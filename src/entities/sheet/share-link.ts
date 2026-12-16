import { Data, Effect } from "effect";

import { withBase } from "../../shared/lib/routing";
import { encodeSnapshot, decodeSnapshot } from "./share-snapshot";
import type { Sheet } from "./sheet";

const MAX_SHARE_URL_LENGTH = 2_000;
const SECRET_MODE = 4;
const MIN_PASSWORD_LENGTH = 15;
const SALT_LENGTH = 16;
const NONCE_LENGTH = 12;
const TAG_LENGTH = 16;
const HEADER_LENGTH = SALT_LENGTH + NONCE_LENGTH;
const SECRET_OVERHEAD = HEADER_LENGTH + TAG_LENGTH;
const KEY_ITERATIONS = 600_000;
const SECRET_CONTEXT = new TextEncoder().encode("calcout:secret:compact");

export type ShareLink =
  | { kind: "unrelated" }
  | { kind: "invalid" }
  | { kind: "oversized" }
  | { kind: "plain"; sheet: Sheet }
  | { kind: "secret"; bytes: Uint8Array<ArrayBuffer> };

export class ShareLinkTooLongError extends Data.TaggedError("ShareLinkTooLong") {
  override readonly message = "This Sheet is too large to share by link.";
}

export class ShareCryptoUnavailableError extends Data.TaggedError("ShareCryptoUnavailable") {
  override readonly message = "Protected links require Web Crypto in a secure browser context.";
}

export class ShareLinkAuthenticationError extends Data.TaggedError("ShareLinkAuthentication") {
  override readonly message =
    "That password didn’t unlock this Sheet. Check the password or ask for a new link.";
}

export class SharePasswordTooShortError extends Data.TaggedError("SharePasswordTooShort") {
  override readonly message = "Use at least 15 characters.";
}

export class ShareLinkMalformedError extends Data.TaggedError("ShareLinkMalformed")<{
  readonly message: string;
  readonly cause?: unknown;
}> {}

export type CreateSecretShareLinkError =
  | SharePasswordTooShortError
  | ShareLinkTooLongError
  | ShareCryptoUnavailableError;

export type DecryptSecretShareLinkError =
  | ShareLinkMalformedError
  | ShareCryptoUnavailableError
  | ShareLinkAuthenticationError;

export function sharePasswordLength(password: string): number {
  return Array.from(password).length;
}

export function isSharePasswordValid(password: string): boolean {
  return sharePasswordLength(password) >= MIN_PASSWORD_LENGTH;
}

function encodeBase64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

function shareLinkPrefix(origin: string, mode: number, byteLength: number): string | null {
  const root = new URL(withBase("/"), origin);
  const prefix = `${root.href}#${mode}`;
  return prefix.length + Math.ceil((byteLength * 4) / 3) > MAX_SHARE_URL_LENGTH ? null : prefix;
}

export function createPlainShareLink({ sheet, origin }: { sheet: Sheet; origin: string }): string {
  const snapshot = encodeSnapshot(sheet);
  if (!snapshot) throw new ShareLinkTooLongError();
  const prefix = shareLinkPrefix(origin, snapshot.mode, snapshot.bytes.length);
  if (prefix === null) throw new ShareLinkTooLongError();
  return prefix + encodeBase64Url(snapshot.bytes);
}

const webCrypto = Effect.suspend(() => {
  const crypto = globalThis.crypto;
  return !crypto?.subtle || typeof crypto.getRandomValues !== "function"
    ? Effect.fail(new ShareCryptoUnavailableError())
    : Effect.succeed(crypto);
});

async function deriveSecretKey({
  subtle,
  password,
  salt,
  usage,
}: {
  subtle: SubtleCrypto;
  password: string;
  salt: Uint8Array<ArrayBuffer>;
  usage: "encrypt" | "decrypt";
}): Promise<CryptoKey> {
  const material = await subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: KEY_ITERATIONS },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    [usage],
  );
}

function secretAlgorithm(iv: Uint8Array<ArrayBuffer>): AesGcmParams {
  return { name: "AES-GCM", iv, additionalData: SECRET_CONTEXT, tagLength: TAG_LENGTH * 8 };
}

export function createSecretShareLink({
  sheet,
  origin,
  password,
}: {
  sheet: Sheet;
  origin: string;
  password: string;
}): Effect.Effect<string, CreateSecretShareLinkError> {
  return Effect.gen(function* () {
    if (!isSharePasswordValid(password)) return yield* new SharePasswordTooShortError();

    const encoded = encodeSnapshot(sheet);
    if (!encoded) return yield* new ShareLinkTooLongError();
    const snapshot = new Uint8Array(encoded.bytes.length + 1);
    snapshot[0] = encoded.mode;
    snapshot.set(encoded.bytes, 1);
    const byteLength = snapshot.length + SECRET_OVERHEAD;
    const prefix = shareLinkPrefix(origin, SECRET_MODE, byteLength);
    if (prefix === null) return yield* new ShareLinkTooLongError();
    const crypto = yield* webCrypto;
    const bytes = new Uint8Array(byteLength);
    const salt = crypto.getRandomValues(bytes.subarray(0, SALT_LENGTH));
    const nonce = crypto.getRandomValues(bytes.subarray(SALT_LENGTH, HEADER_LENGTH));
    const key = yield* Effect.promise(() =>
      deriveSecretKey({ subtle: crypto.subtle, password, salt, usage: "encrypt" }),
    );
    const ciphertext = yield* Effect.promise(() =>
      crypto.subtle.encrypt(secretAlgorithm(nonce), key, snapshot),
    );
    bytes.set(new Uint8Array(ciphertext), HEADER_LENGTH);
    return prefix + encodeBase64Url(bytes);
  });
}

function malformedShareLink(cause: unknown): ShareLinkMalformedError {
  const message = cause instanceof Error ? cause.message : "The protected share link is invalid.";
  return new ShareLinkMalformedError({ message, cause });
}

export function decryptSecretShareLink({
  bytes,
  password,
}: {
  bytes: Uint8Array<ArrayBuffer>;
  password: string;
}): Effect.Effect<Sheet, DecryptSecretShareLinkError> {
  return Effect.gen(function* () {
    if (bytes.length <= SECRET_OVERHEAD) {
      return yield* new ShareLinkMalformedError({
        message: "The protected share link is incomplete.",
      });
    }

    const { subtle } = yield* webCrypto;
    const salt = bytes.subarray(0, SALT_LENGTH);
    const nonce = bytes.subarray(SALT_LENGTH, HEADER_LENGTH);
    const ciphertext = bytes.subarray(HEADER_LENGTH);
    const key = yield* Effect.tryPromise({
      try: () => deriveSecretKey({ subtle, password, salt, usage: "decrypt" }),
      catch: malformedShareLink,
    });
    const snapshot = yield* Effect.tryPromise({
      try: () => subtle.decrypt(secretAlgorithm(nonce), key, ciphertext),
      catch: (cause) =>
        cause instanceof DOMException && cause.name === "OperationError"
          ? new ShareLinkAuthenticationError()
          : malformedShareLink(cause),
    });
    return yield* Effect.try({
      try: () => {
        const data = new Uint8Array(snapshot);
        return decodeSnapshot(data[0], data.subarray(1));
      },
      catch: malformedShareLink,
    });
  });
}

export function readShareLink(href: string): ShareLink {
  const hashIndex = href.indexOf("#");
  if (hashIndex === -1) return { kind: "unrelated" };
  const fragment = href.slice(hashIndex + 1);
  if (!/^[0-4]/.test(fragment)) return { kind: "unrelated" };
  if (href.length > MAX_SHARE_URL_LENGTH) return { kind: "oversized" };

  const mode = Number(fragment[0]);
  const payload = fragment.slice(1);
  if (/[^A-Za-z0-9_-]/.test(payload)) return { kind: "invalid" };
  try {
    const binary = atob(payload.replaceAll("-", "+").replaceAll("_", "/"));
    const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    if (encodeBase64Url(bytes) !== payload) return { kind: "invalid" };

    if (mode !== SECRET_MODE) return { kind: "plain", sheet: decodeSnapshot(mode, bytes) };
    return bytes.length > SECRET_OVERHEAD ? { kind: "secret", bytes } : { kind: "invalid" };
  } catch {
    return { kind: "invalid" };
  }
}
