import { Effect } from "effect";
import { expect, it, vi } from "vitest";

import { InstallPromptFailed, startInstallPrompt } from "./install-prompt";

function installEvent(prompt: () => Promise<void>) {
  return Object.assign(new Event("beforeinstallprompt"), {
    prompt,
    userChoice: Promise.resolve({ outcome: "accepted" as const }),
  });
}

it("shows the prompt before returning and reports the choice", async () => {
  const prompt = vi.fn<() => Promise<void>>().mockResolvedValue();
  const choice = startInstallPrompt(installEvent(prompt));
  expect(prompt).toHaveBeenCalledOnce();
  expect(await Effect.runPromise(choice)).toBe("accepted");
});

it("fails with InstallPromptFailed when the browser refuses the prompt", async () => {
  const cause = new Error("already used");
  const choice = startInstallPrompt(installEvent(() => Promise.reject(cause)));
  expect(await Effect.runPromise(Effect.flip(choice))).toEqual(new InstallPromptFailed({ cause }));
});
