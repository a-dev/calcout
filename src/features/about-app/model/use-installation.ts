import { useEffect, useState } from "react";

import { useEffectTask } from "../../../shared/lib/effect";
import { startInstallPrompt, type BeforeInstallPromptEvent } from "./install-prompt";

export type InstallState = "ios" | "available" | "unavailable";

export type Installation = {
  state: InstallState;
  install: () => void;
};

function isIosBrowser(): boolean {
  return (
    /iPad|iPhone|iPod/u.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

export function useInstallation(): Installation {
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [iosInstall] = useState(isIosBrowser);

  useEffect(() => {
    const captureInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", captureInstallPrompt);
    return () => window.removeEventListener("beforeinstallprompt", captureInstallPrompt);
  }, []);

  const { run, isRunning } = useEffectTask(
    (choice: ReturnType<typeof startInstallPrompt>) => choice,
    {
      onExit: (result) => {
        if (result._tag === "Success") {
          if (result.value === "accepted") setInstallPrompt(null);
          return;
        }
        console.error(result._tag === "Failure" ? result.error : result.cause);
      },
    },
  );

  const install = () => {
    if (installPrompt !== null && !isRunning()) run(startInstallPrompt(installPrompt));
  };

  return {
    state: iosInstall ? "ios" : installPrompt === null ? "unavailable" : "available",
    install,
  };
}
