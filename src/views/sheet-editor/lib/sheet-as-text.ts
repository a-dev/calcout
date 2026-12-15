import { evaluateSheet, type DisplaySettings } from "@/shared/engine";

import { linesSource, type Line } from "@/entities/sheet";

export function sheetAsText(lines: readonly Line[], displaySettings: DisplaySettings = {}): string {
  const { results } = evaluateSheet(linesSource(lines), displaySettings);
  return lines
    .map(({ text }, index) => {
      const result = results[index] ?? null;
      if (result === null || alreadyShows(text, result)) return text;
      return `${text.trimEnd()} = ${result}`;
    })
    .join("\n");
}

function alreadyShows(text: string, result: string): boolean {
  const typed = text.trimEnd();
  return typed.endsWith(result) && /=\s*$/.test(typed.slice(0, -result.length));
}
