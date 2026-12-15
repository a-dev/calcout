import { createSheet, derivedTitle, type Sheet } from "../sheet";

const TITLE_DISPLAY_LIMIT = 80;

export function sortedSheets(sheets: readonly Sheet[]): Sheet[] {
  return [...sheets].sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
}

export function upsertSheet(sheets: readonly Sheet[], sheet: Sheet): Sheet[] {
  const rest = sheets.filter((item) => item.id !== sheet.id);
  const at = rest.findIndex((item) => item.updatedAt.localeCompare(sheet.updatedAt) <= 0);
  rest.splice(at === -1 ? rest.length : at, 0, sheet);
  return rest;
}

export function filterSheets(sheets: readonly Sheet[], query: string): readonly Sheet[] {
  if (query === "") return sheets;
  const term = query.toLocaleLowerCase();
  return sheets.filter((sheet) => derivedTitle(sheet).toLocaleLowerCase().includes(term));
}

export function displayTitle(sheet: Sheet): string {
  const title = derivedTitle(sheet);
  return title.length > TITLE_DISPLAY_LIMIT ? `${title.slice(0, TITLE_DISPLAY_LIMIT - 1)}…` : title;
}

export function ensureNonEmptyLibrary(sheets: Sheet[]): Sheet[] {
  return sheets.length === 0 ? [createSheet()] : sheets;
}
