import { Data, Effect } from "effect";

export type BeforeInstallPromptEvent = Event & {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

export class InstallPromptFailed extends Data.TaggedError("InstallPromptFailed")<{
  readonly cause: unknown;
}> {}

/** Shows the prompt before it returns, so the click keeps its user activation. The returned Effect waits for the choice of the user. */
export function startInstallPrompt(
  event: BeforeInstallPromptEvent,
): Effect.Effect<"accepted" | "dismissed", InstallPromptFailed> {
  const choice = (async () => {
    await event.prompt();
    return (await event.userChoice).outcome;
  })();
  return Effect.tryPromise({
    try: () => choice,
    catch: (cause) => new InstallPromptFailed({ cause }),
  });
}
