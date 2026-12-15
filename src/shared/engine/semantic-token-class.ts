import type { SemanticToken } from "./sheet-language";

export function semanticTokenClass(kind: SemanticToken["kind"]): string {
  return `cm-calcout-${kind.replace(/[A-Z]/gu, (letter) => `-${letter.toLowerCase()}`)}`;
}
