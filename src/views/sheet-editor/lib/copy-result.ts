import { Effect } from "effect";

import { showToast } from "@/shared/ui";

import { startClipboardWrite } from "./clipboard";
import type { ActiveResult } from "./evaluation-extension";

const COPY_TOAST_ID = "result-copied";

export function confirmResultCopied(result: ActiveResult): void {
  const shown = result.display ?? result.fullPrecision;
  if (shown === null) return;
  showToast(`${shown} copied`, {
    size: "s",
    timeout: 2000,
    dismissible: false,
    priority: "low",
    id: COPY_TOAST_ID,
  });
}

export function reportCopyFailure(): void {
  showToast("Calcout could not copy this Result to the clipboard.", { priority: "high" });
}

export function copyResultToClipboard(result: ActiveResult): void {
  const value = result.fullPrecision;
  if (value === null) return;
  Effect.runFork(
    startClipboardWrite(value).pipe(
      Effect.match({
        onSuccess: () => confirmResultCopied(result),
        onFailure: reportCopyFailure,
      }),
    ),
  );
}
