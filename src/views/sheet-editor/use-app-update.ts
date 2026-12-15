import { useEffect, useRef, useState } from "react";

import { useEffectTask } from "@/shared/lib/effect";
import { closeToast, showToast } from "@/shared/ui";

import { applyUpdate, watchForUpdate } from "./app-update";

const UPDATE_TOAST_ID = "app-update";
const UPDATE_READY = "Update ready.";
const OUT_OF_DATE = "This tab is out of date and cannot read every Sheet in your Library.";

export function AppUpdatePrompt({ hasUnreadableSchema }: { hasUnreadableSchema: boolean }): null {
  useAppUpdate(hasUnreadableSchema);
  return null;
}

function useAppUpdate(hasUnreadableSchema: boolean): void {
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);
  const [dismissedWorker, setDismissedWorker] = useState<ServiceWorker | null>(null);
  const registration = useRef<ServiceWorkerRegistration | null>(null);

  const watch = useEffectTask(watchForUpdate);
  const update = useEffectTask(applyUpdate);

  useEffect(() => {
    watch.run({
      onRegistered: (registered) => {
        registration.current = registered;
      },
      onWaiting: setWaitingWorker,
    });
    return () => {
      registration.current = null;
    };
  }, [watch.run]);

  const showing =
    hasUnreadableSchema || (waitingWorker !== null && waitingWorker !== dismissedWorker);
  useEffect(() => {
    if (!showing) return;
    showToast(hasUnreadableSchema ? OUT_OF_DATE : UPDATE_READY, {
      id: UPDATE_TOAST_ID,
      placement: "inline",
      timeout: 0,
      priority: "high",
      dismissible: !hasUnreadableSchema,
      action: {
        label: "Reload",
        run: () => {
          if (!update.isRunning()) update.run(registration.current);
        },
      },
      onClose: () => setDismissedWorker(waitingWorker),
    });
  }, [showing, waitingWorker, hasUnreadableSchema, update.isRunning, update.run]);

  useEffect(() => {
    if (!showing) closeToast(UPDATE_TOAST_ID);
  }, [showing]);

  useEffect(() => () => closeToast(UPDATE_TOAST_ID), []);
}
