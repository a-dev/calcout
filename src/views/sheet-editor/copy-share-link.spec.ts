import { Cause, Effect, Exit, Fiber, Option } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createSheet } from "@/entities/sheet";

import { awaitCopy, startCopy } from "./copy-share-link";

const ORIGIN = "https://calcout.test";
const PASSWORD = "correct horse battery staple";

type Clipboard = { writeText?: (text: string) => Promise<void>; write?: unknown };

function stubClipboard(clipboard: Clipboard, clipboardItem?: unknown) {
  vi.stubGlobal("navigator", { clipboard });
  vi.stubGlobal("ClipboardItem", clipboardItem);
}

class FakeClipboardItem {
  readonly items: Record<string, Promise<Blob>>;
  constructor(items: Record<string, Promise<Blob>>) {
    this.items = items;
  }
}

function request(overrides: Partial<Parameters<typeof startCopy>[0]> = {}) {
  return {
    sheet: createSheet("a = 1"),
    secure: false,
    password: "",
    origin: ORIGIN,
    ready: null,
    ...overrides,
  };
}

async function copy(started: ReturnType<typeof startCopy>) {
  const exit = await Effect.runPromiseExit(awaitCopy(started));
  if (Exit.isSuccess(exit)) return exit.value;
  const error = Exit.findErrorOption(exit);
  return Option.isSome(error) ? error.value._tag : Cause.pretty(exit.cause);
}

afterEach(() => vi.unstubAllGlobals());

describe("startCopy", () => {
  it("starts a plain write before returning, for user activation", async () => {
    const writeText = vi.fn<(text: string) => Promise<void>>().mockResolvedValue();
    stubClipboard({ writeText });
    const started = startCopy(request());
    expect(writeText).toHaveBeenCalledOnce();
    expect(await copy(started)).toEqual({ kind: "copied" });
  });

  it("starts a protected write before the link is ready", async () => {
    let item: FakeClipboardItem | undefined;
    const write = vi.fn<(items: FakeClipboardItem[]) => Promise<void>>(async ([pending]) => {
      item = pending;
      await pending!.items["text/plain"];
    });
    stubClipboard({ write }, FakeClipboardItem);
    const started = startCopy(request({ secure: true, password: PASSWORD }));
    expect(write).toHaveBeenCalledOnce();
    expect(await copy(started)).toEqual({ kind: "copied" });
    expect(await (await item!.items["text/plain"])!.text()).toMatch(`${ORIGIN}/#4`);
  });

  it("prepares a protected link when pending clipboard items are unsupported", async () => {
    const writeText = vi.fn<(text: string) => Promise<void>>().mockResolvedValue();
    stubClipboard({ writeText });
    const sheet = createSheet("b = 2");
    const ready = await copy(startCopy(request({ sheet, secure: true, password: PASSWORD })));
    expect(ready).toMatchObject({ kind: "ready", sheet });
    expect(writeText).not.toHaveBeenCalled();

    const again = startCopy(
      request({ sheet, secure: true, password: PASSWORD, ready: ready as never }),
    );
    expect(writeText).toHaveBeenCalledWith((ready as { link: string }).link);
    expect(await copy(again)).toEqual({ kind: "copied" });
  });
});

describe("awaitCopy errors", () => {
  it("reports a Sheet that left the Library", async () => {
    stubClipboard({ writeText: vi.fn<(text: string) => Promise<void>>() });
    expect(await copy(startCopy(request({ sheet: undefined })))).toBe("SheetNotInLibrary");
  });

  it("reports a link that is too long", async () => {
    stubClipboard({ writeText: vi.fn<(text: string) => Promise<void>>() });
    expect(
      await copy(
        startCopy(
          request({ sheet: createSheet(Array.from({ length: 2000 }, (_, i) => i).join(",")) }),
        ),
      ),
    ).toBe("ShareLinkTooLong");
  });

  it("reports unavailable Web Crypto", async () => {
    stubClipboard({ write: vi.fn<() => Promise<void>>() }, FakeClipboardItem);
    const secure = request({ secure: true, password: PASSWORD });
    vi.stubGlobal("crypto", {});
    expect(await copy(startCopy(secure))).toBe("ShareCryptoUnavailable");
  });

  it("reports a refused clipboard write", async () => {
    stubClipboard({
      writeText: vi
        .fn<(text: string) => Promise<void>>()
        .mockRejectedValue(new DOMException("No", "NotAllowedError")),
    });
    expect(await copy(startCopy(request()))).toBe("ClipboardWriteFailed");
  });

  it("reports a missing clipboard", async () => {
    stubClipboard({});
    expect(await copy(startCopy(request({ secure: true, password: PASSWORD })))).toBe(
      "ClipboardWriteFailed",
    );
  });
});

describe("awaitCopy interruption", () => {
  it("aborts a protected write so a stale link never reaches the clipboard", async () => {
    let written: Blob | undefined;
    const write = vi.fn<(items: FakeClipboardItem[]) => Promise<void>>(async ([pending]) => {
      written = await pending!.items["text/plain"];
    });
    stubClipboard({ write }, FakeClipboardItem);
    const started = startCopy(request({ secure: true, password: PASSWORD }));
    const fiber = Effect.runFork(awaitCopy(started));
    await Effect.runPromise(Fiber.interrupt(fiber));
    await expect(started.done).rejects.toMatchObject({ name: "AbortError" });
    expect(written).toBeUndefined();
  });
});
