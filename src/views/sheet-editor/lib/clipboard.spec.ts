import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";

import { ClipboardWriteFailed, startClipboardWrite } from "./clipboard";

afterEach(() => vi.unstubAllGlobals());

it("starts the write before returning, for user activation", async () => {
  const writeText = vi.fn<(text: string) => Promise<void>>().mockResolvedValue();
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  const written = startClipboardWrite("42");
  expect(writeText).toHaveBeenCalledWith("42");
  await Effect.runPromise(written);
});

it.each([
  ["refused", { writeText: () => Promise.reject(new Error("denied")) }],
  ["missing", undefined],
])("fails with ClipboardWriteFailed when the clipboard is %s", async (_, clipboard) => {
  vi.stubGlobal("navigator", { clipboard });
  const error = await Effect.runPromise(Effect.flip(startClipboardWrite("42")));
  expect(error).toBeInstanceOf(ClipboardWriteFailed);
});
