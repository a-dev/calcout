import { Layer } from "effect";
import { expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";

import {
  createAppRuntime,
  EffectRuntimeProvider,
  type AppServices,
} from "../../../shared/lib/effect";
import { useInstallation } from "./use-installation";

function Probe() {
  const { state, install } = useInstallation(false);
  return <button onClick={install}>{state}</button>;
}

it("shows the prompt once and forgets it after the user accepts", async () => {
  const choice = Promise.withResolvers<{ outcome: "accepted" }>();
  const prompt = vi.fn<() => Promise<void>>().mockResolvedValue();
  const runtime = createAppRuntime(Layer.empty as unknown as Layer.Layer<AppServices>);
  const screen = await render(
    <EffectRuntimeProvider runtime={runtime}>
      <Probe />
    </EffectRuntimeProvider>,
  );
  window.dispatchEvent(
    Object.assign(new Event("beforeinstallprompt"), { prompt, userChoice: choice.promise }),
  );

  const button = screen.getByRole("button");
  await expect.element(button).toHaveTextContent("available");
  await button.click();
  await button.click();
  expect(prompt).toHaveBeenCalledOnce();

  choice.resolve({ outcome: "accepted" });
  await expect.element(button).toHaveTextContent("unavailable");
});
