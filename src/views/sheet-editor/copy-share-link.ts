import { Data, Effect } from "effect";

import {
  createPlainShareLink,
  createSecretShareLink,
  ShareCryptoUnavailableError,
  ShareLinkTooLongError,
  type Sheet,
} from "@/entities/sheet";

import { ClipboardWriteFailed } from "./lib/clipboard";

export class SheetNotInLibrary extends Data.TaggedError("SheetNotInLibrary") {}

export type CopyShareLinkError =
  | SheetNotInLibrary
  | ShareLinkTooLongError
  | ShareCryptoUnavailableError
  | ClipboardWriteFailed;

export type CopyOutcome = { kind: "copied" } | { kind: "ready"; sheet: Sheet; link: string };

export type StartedCopy = { readonly done: Promise<CopyOutcome>; readonly abort: () => void };

type CopyRequest = {
  sheet: Sheet | undefined;
  secure: boolean;
  password: string;
  origin: string;
  ready: { sheet: Sheet; link: string } | null;
};

async function writeLink(
  { sheet, secure, password, origin, ready }: CopyRequest,
  signal: AbortSignal,
): Promise<CopyOutcome> {
  if (!sheet) throw new SheetNotInLibrary();
  if (ready && ready.sheet === sheet) {
    await navigator.clipboard.writeText(ready.link);
    return { kind: "copied" };
  }
  if (!secure) {
    await navigator.clipboard.writeText(createPlainShareLink({ sheet, origin }));
    return { kind: "copied" };
  }

  const link = Effect.runPromise(createSecretShareLink({ sheet, origin, password }));
  if (typeof ClipboardItem !== "undefined" && typeof navigator.clipboard?.write === "function") {
    const data = link.then((value) => {
      signal.throwIfAborted();
      return new Blob([value], { type: "text/plain" });
    });
    const write = async () =>
      navigator.clipboard.write([new ClipboardItem({ "text/plain": data })]);
    const [encoded, written] = await Promise.allSettled([data, write()]);
    if (encoded.status === "rejected") throw encoded.reason;
    if (written.status === "rejected") throw written.reason;
    return { kind: "copied" };
  }
  if (typeof navigator.clipboard?.writeText === "function") {
    return { kind: "ready", sheet, link: await link };
  }
  await link;
  throw new Error("Clipboard unavailable.");
}

/** Call this in the click handler. Browsers that require user activation reject a clipboard write that starts later. */
export function startCopy(request: CopyRequest): StartedCopy {
  const controller = new AbortController();
  return { done: writeLink(request, controller.signal), abort: () => controller.abort() };
}

export function awaitCopy({
  done,
  abort,
}: StartedCopy): Effect.Effect<CopyOutcome, CopyShareLinkError> {
  return Effect.tryPromise({
    try: (signal) => {
      signal.addEventListener("abort", abort, { once: true });
      return done;
    },
    catch: (cause) =>
      cause instanceof SheetNotInLibrary ||
      cause instanceof ShareLinkTooLongError ||
      cause instanceof ShareCryptoUnavailableError
        ? cause
        : new ClipboardWriteFailed({ cause }),
  });
}
