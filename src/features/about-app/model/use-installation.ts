import { useCallback, useEffect, useRef, useState } from "react";

import { useEffectTask } from "../../../shared/lib/effect";
import { showToast } from "../../../shared/ui";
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

export function useInstallation(storageIsEvictable: boolean): Installation {
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [iosInstall] = useState(isIosBrowser);
  const durabilityNudgeShown = useRef(false);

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

  const showPrompt = useCallback(
    (event: BeforeInstallPromptEvent) => {
      if (!isRunning()) run(startInstallPrompt(event));
    },
    [run, isRunning],
  );

  const install = () => {
    if (installPrompt !== null) showPrompt(installPrompt);
  };

  useEffect(() => {
    if (!storageIsEvictable || durabilityNudgeShown.current) return;
    if (iosInstall) {
      durabilityNudgeShown.current = true;
      showToast(
        "Some browsers are more likely to grant persistent storage after you install Calcout. On iPhone or iPad, choose Share → Add to Home Screen.",
        { placement: "inline" },
      );
      return;
    }
    if (installPrompt === null) return;
    durabilityNudgeShown.current = true;
    const capturedPrompt = installPrompt;
    showToast(
      "Some browsers are more likely to grant persistent storage after you install Calcout.",
      {
        placement: "inline",
        action: {
          label: "Install Calcout",
          run: () => showPrompt(capturedPrompt),
        },
      },
    );
  }, [installPrompt, iosInstall, showPrompt, storageIsEvictable]);

  return {
    state: iosInstall ? "ios" : installPrompt === null ? "unavailable" : "available",
    install,
  };
}
