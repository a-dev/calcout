import { MapMode, type ChangeSet, type Text } from "@codemirror/state";

import { createLine, type Line } from "@/entities/sheet";

export function preserveLineIdentities(
  previous: readonly Line[],
  before: Text,
  after: Text,
  changes: ChangeSet,
): Line[] {
  const identities = new Map<number, string>();

  for (let lineNumber = 1; lineNumber <= before.lines; lineNumber += 1) {
    const previousLine = previous[lineNumber - 1];
    if (previousLine === undefined) continue;
    const oldStart = before.line(lineNumber).from;
    const mapped = changes.mapPos(oldStart, 1, MapMode.TrackAfter);
    if (mapped === null) continue;
    const nextLine = after.lineAt(mapped);
    if (!identities.has(nextLine.number)) identities.set(nextLine.number, previousLine.id);
  }

  const lines: Line[] = [];
  for (let lineNumber = 1; lineNumber <= after.lines; lineNumber += 1) {
    const line = after.line(lineNumber);
    const id = identities.get(lineNumber);
    lines.push(id === undefined ? createLine(line.text) : { id, text: line.text });
  }
  return lines;
}
