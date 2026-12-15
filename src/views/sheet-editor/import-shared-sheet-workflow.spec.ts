import { Cause, Effect, Exit, Layer, Option } from "effect";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { Library, LibraryWriteFailed } from "@/entities/library";
import {
  createSecretShareLink,
  createSheet,
  readShareLink,
  type ShareLink,
  type Sheet,
} from "@/entities/sheet";

import { importSharedSheet } from "./import-shared-sheet-workflow";

const importSheets = vi.fn<(sheets: Sheet[]) => Promise<{ persisted: boolean }>>();
const FakeLibrary = Layer.succeed(Library, {
  importSheets: (sheets) =>
    Effect.tryPromise({
      try: () => importSheets(sheets),
      catch: (cause) => new LibraryWriteFailed({ cause }),
    }),
  flush: Effect.void,
});

const PASSWORD = "correct horse battery staple";
const ORIGIN = "https://calcout.test";

type ImportableLink = Extract<ShareLink, { kind: "plain" | "secret" }>;

async function secretLink() {
  const href = await Effect.runPromise(
    createSecretShareLink({
      sheet: createSheet("a = 1"),
      origin: ORIGIN,
      password: PASSWORD,
    }),
  );
  return readShareLink(href) as Extract<ShareLink, { kind: "secret" }>;
}

async function outcome(
  {
    link,
    password = PASSWORD,
    isCurrent = () => true,
  }: { link: ImportableLink; password?: string; isCurrent?: () => boolean },
  signal = new AbortController().signal,
) {
  const exit = await Effect.runPromiseExit(
    importSharedSheet({ link, password, isCurrent }).pipe(Effect.provide(FakeLibrary)),
    { signal },
  );
  if (Exit.isSuccess(exit)) return { tag: "Success", sheet: exit.value };
  const error = Exit.findErrorOption(exit);
  if (Option.isSome(error)) return { tag: error.value._tag };
  return { tag: Cause.hasInterruptsOnly(exit.cause) ? "Interrupted" : "Defect" };
}

describe("importSharedSheet", () => {
  beforeEach(() => {
    importSheets.mockReset();
    importSheets.mockResolvedValue({ persisted: true });
  });

  it("imports a protected link with the correct password", async () => {
    expect((await outcome({ link: await secretLink() })).tag).toBe("Success");
    expect(importSheets).toHaveBeenCalledOnce();
  });

  it("imports a plain link without decrypting", async () => {
    const sheet = createSheet("b = 2");
    expect(await outcome({ link: { kind: "plain", sheet } })).toEqual({ tag: "Success", sheet });
  });

  it("reports a wrong password and does not persist", async () => {
    const result = await outcome({ link: await secretLink(), password: "wrong password, long" });
    expect(result.tag).toBe("ShareLinkAuthentication");
    expect(importSheets).not.toHaveBeenCalled();
  });

  it("reports malformed protected data", async () => {
    const link = await secretLink();
    const bytes = link.bytes.slice();
    bytes[bytes.length - 1]! ^= 1;
    expect((await outcome({ link: { kind: "secret", bytes } })).tag).toBe(
      "ShareLinkAuthentication",
    );
    const short = new Uint8Array(4);
    expect((await outcome({ link: { kind: "secret", bytes: short } })).tag).toBe(
      "ShareLinkMalformed",
    );
  });

  it("reports unavailable Web Crypto", async () => {
    const link = await secretLink();
    vi.stubGlobal("crypto", {});
    try {
      expect((await outcome({ link })).tag).toBe("ShareCryptoUnavailable");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("reports a failed persistence write", async () => {
    importSheets.mockRejectedValue(new Error("quota"));
    expect((await outcome({ link: await secretLink() })).tag).toBe("LibraryWriteFailed");
  });

  it("skips persistence when the attempt is no longer current after decryption", async () => {
    let current = true;
    const link = await secretLink();
    const pending = outcome({ link, isCurrent: () => current });
    current = false;
    expect((await pending).tag).toBe("StaleAttempt");
    expect(importSheets).not.toHaveBeenCalled();
  });

  it("reports any outcome of a stale attempt as stale", async () => {
    let current = true;
    importSheets.mockImplementation(async () => {
      current = false;
      throw new Error("quota");
    });
    const result = await outcome({
      link: { kind: "plain", sheet: createSheet() },
      isCurrent: () => current,
    });
    expect(result.tag).toBe("StaleAttempt");
  });

  it("interrupts an attempt dismissed during decryption and skips persistence", async () => {
    const controller = new AbortController();
    const pending = outcome({ link: await secretLink() }, controller.signal);
    controller.abort();
    expect((await pending).tag).toBe("Interrupted");
    expect(importSheets).not.toHaveBeenCalled();
  });

  it("lets an in-flight write finish but drops its result after interruption", async () => {
    const write = Promise.withResolvers<{ persisted: boolean }>();
    importSheets.mockReturnValue(write.promise);
    const controller = new AbortController();
    const pending = outcome(
      { link: { kind: "plain", sheet: createSheet("c = 3") } },
      controller.signal,
    );
    await vi.waitFor(() => expect(importSheets).toHaveBeenCalledOnce());
    controller.abort();
    write.resolve({ persisted: true });
    expect((await pending).tag).toBe("Interrupted");
  });

  it("separates unexpected failures from expected outcomes", async () => {
    importSheets.mockImplementation(() => {
      throw new TypeError("bug");
    });
    expect((await outcome({ link: { kind: "plain", sheet: createSheet() } })).tag).toBe(
      "LibraryWriteFailed",
    );
    const isCurrent = vi
      .fn<() => boolean>()
      .mockImplementationOnce(() => {
        throw new Error("bug");
      })
      .mockReturnValue(true);
    expect((await outcome({ link: { kind: "plain", sheet: createSheet() }, isCurrent })).tag).toBe(
      "Defect",
    );
  });
});
