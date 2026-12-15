import { Data, Effect } from "effect";

export class ClipboardWriteFailed extends Data.TaggedError("ClipboardWriteFailed")<{
  readonly cause: unknown;
}> {}

export function startClipboardWrite(text: string): Effect.Effect<void, ClipboardWriteFailed> {
  const written = (async () => navigator.clipboard.writeText(text))();
  return Effect.tryPromise({
    try: () => written,
    catch: (cause) => new ClipboardWriteFailed({ cause }),
  });
}
