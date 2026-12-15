import { derivedTitle, serializeExportFile, type Sheet } from "@/entities/sheet";

function filenameSlug(value: string): string {
  const slug = value
    .normalize("NFKD")
    .replace(/\p{Mark}/gu, "")
    .toLocaleLowerCase()
    .replace(/[^\p{Letter}\p{Number}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return slug || "untitled";
}

function exportFilename(sheets: readonly Sheet[], fallback = "library"): string {
  const title = sheets.length === 1 && sheets[0] !== undefined ? derivedTitle(sheets[0]) : fallback;
  return `${filenameSlug(title)}.calcout.json`;
}

export function downloadExportFile(sheets: readonly Sheet[], fallback?: string): void {
  const content = JSON.stringify(serializeExportFile(sheets), null, 2);
  const blob = new Blob([content], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = exportFilename(sheets, fallback);
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}
