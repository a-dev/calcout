import { Effect } from "effect";

import type { DisplaySettings } from "@/shared/engine";
import { showToast } from "@/shared/ui";

import type { Line } from "@/entities/sheet";

import { startClipboardWrite } from "./clipboard";
import { sheetAsText } from "./sheet-as-text";

export function copySheetToClipboard(
  lines: readonly Line[],
  displaySettings: DisplaySettings,
): void {
  Effect.runFork(
    startClipboardWrite(sheetAsText(lines, displaySettings)).pipe(
      Effect.match({
        onSuccess: () =>
          showToast("Sheet copied", {
            size: "s",
            timeout: 2000,
            dismissible: false,
            priority: "low",
            id: "sheet-copied",
          }),
        onFailure: () =>
          showToast("Calcout could not copy this Sheet to the clipboard.", { priority: "high" }),
      }),
    ),
  );
}
