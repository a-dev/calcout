import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

type Rgb = { r: number; g: number; b: number };
type Theme = "light" | "dark";

const STYLES = fileURLToPath(new URL("../src/shared/styles/vars/", import.meta.url));

const AA_TEXT = 4.5;
const AA_NON_TEXT = 3;

function oklchToRgb(l: number, c: number, hDeg: number): Rgb {
  const h = (hDeg * Math.PI) / 180;
  const labL = l;
  const a = c * Math.cos(h);
  const b = c * Math.sin(h);

  const lp = labL + 0.3963377774 * a + 0.2158037573 * b;
  const mp = labL - 0.1055613458 * a - 0.0638541728 * b;
  const sp = labL - 0.0894841775 * a - 1.291485548 * b;

  const lc = lp * lp * lp;
  const mc = mp * mp * mp;
  const sc = sp * sp * sp;

  const lr = 4.0767416621 * lc - 3.3077115913 * mc + 0.2309699292 * sc;
  const lg = -1.2684380046 * lc + 2.6097574011 * mc - 0.3413193965 * sc;
  const lb = -0.0041960863 * lc - 0.7034186147 * mc + 1.707614701 * sc;

  return { r: gamma(lr), g: gamma(lg), b: gamma(lb) };
}

function gamma(value: number): number {
  const clamped = Math.min(Math.max(value, 0), 1);
  return clamped <= 0.0031308 ? clamped * 12.92 : 1.055 * clamped ** (1 / 2.4) - 0.055;
}

function relativeLuminance({ r, g, b }: Rgb): number {
  const channel = (value: number) =>
    value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function contrast(foreground: Rgb, background: Rgb): number {
  const a = relativeLuminance(foreground);
  const b = relativeLuminance(background);
  const [light, dark] = a > b ? [a, b] : [b, a];
  return (light! + 0.05) / (dark! + 0.05);
}

function readTokens(file: string): Map<string, string> {
  const source = readFileSync(STYLES + file, "utf8");
  const tokens = new Map<string, string>();
  for (const match of source.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)) {
    tokens.set(match[1]!, match[2]!.replace(/\s+/g, " ").trim());
  }
  return tokens;
}

const palette = readTokens("palette.css");
const roles = readTokens("colors.css");

function splitLightDark(value: string): [string, string] | null {
  const start = value.indexOf("light-dark(");
  if (start === -1) return null;
  let depth = 0;
  let comma = -1;
  const from = start + "light-dark(".length;
  for (let index = from; index < value.length; index += 1) {
    const char = value[index];
    if (char === "(") depth += 1;
    else if (char === ")") {
      if (depth === 0)
        return [value.slice(from, comma).trim(), value.slice(comma + 1, index).trim()];
      depth -= 1;
    } else if (char === "," && depth === 0 && comma === -1) comma = index;
  }
  return null;
}

function splitArguments(value: string, fn: string): string[] | null {
  if (!value.startsWith(fn + "(") || !value.endsWith(")")) return null;
  const inner = value.slice(fn.length + 1, -1);
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let index = 0; index < inner.length; index += 1) {
    const char = inner[index];
    if (char === "(") depth += 1;
    else if (char === ")") depth -= 1;
    else if (char === "," && depth === 0) {
      parts.push(inner.slice(start, index).trim());
      start = index + 1;
    }
  }
  parts.push(inner.slice(start).trim());
  return parts;
}

type Oklch = { l: number; c: number; h: number };

function resolveOklch(value: string, theme: Theme, seen = 0): Oklch | null {
  if (seen > 8) return null;
  const pair = splitLightDark(value);
  if (pair !== null) return resolveOklch(theme === "light" ? pair[0] : pair[1], theme, seen + 1);

  const varMatch = value.match(/^var\((--[a-z0-9-]+)\)$/);
  if (varMatch !== null) {
    const name = varMatch[1]!;
    const next = palette.get(name) ?? roles.get(name);
    return next === undefined ? null : resolveOklch(next, theme, seen + 1);
  }

  const mix = splitArguments(value, "color-mix");
  if (mix !== null && mix.length === 3 && mix[0] === "in oklch") {
    const withPercent = mix[1]!.match(/^(.*)\s+([\d.]+)%$/);
    if (withPercent === null) return null;
    const first = resolveOklch(withPercent[1]!.trim(), theme, seen + 1);
    const second = resolveOklch(mix[2]!, theme, seen + 1);
    if (first === null || second === null) return null;
    const weight = Number(withPercent[2]) / 100;
    const blend = (a: number, b: number) => a * weight + b * (1 - weight);
    return {
      l: blend(first.l, second.l),
      c: blend(first.c, second.c),
      h: blend(first.h, second.h),
    };
  }

  const oklch = value.match(
    /^oklch\(\s*([\d.]+)%\s+([\d.]+)\s+([\d.]+)deg(?:\s*\/\s*([\d.]+)%)?\s*\)$/,
  );
  if (oklch !== null) {
    return { l: Number(oklch[1]) / 100, c: Number(oklch[2]), h: Number(oklch[3]) };
  }
  return null;
}

function resolve(value: string, theme: Theme): Rgb | null {
  const color = resolveOklch(value, theme);
  return color === null ? null : oklchToRgb(color.l, color.c, color.h);
}

type Pair = { label: string; fg: string; bg: string; threshold?: number };

const SHEET_BG = "--color-sheet-bg";
const SURFACE_BG = "--color-surface-bg";
const BODY_BG = "--color-body-bg";
const PANEL_BG = "--color-panel-bg";

const SHEET_ROLES = [
  "number",
  "percent",
  "line-reference",
  "variable-definition",
  "variable-reference",
  "function-definition",
  "function-call",
  "parameter",
  "label",
  "label-separator",
  "equals-binding",
  "equals-result",
  "aggregate",
  "operator",
  "operator-word",
  "paren",
  "comma",
  "colon",
  "prose",
  "island-prose",
  "silenced",
  "unknown",
  "unresolved",
  "result-value",
  "result-sign",
];

const PAIRS: Pair[] = [
  ...SHEET_ROLES.map((role) => ({
    label: `sheet/${role}`,
    fg: `--color-sheet-${role}`,
    bg: SHEET_BG,
  })),
  { label: "sheet/prose on band", fg: "--color-sheet-prose", bg: "--color-sheet-line-band" },
  {
    label: "sheet/result-value on band",
    fg: "--color-sheet-result-value",
    bg: "--color-sheet-line-band",
  },
  {
    label: "sheet/number on active line",
    fg: "--color-sheet-number",
    bg: "--color-sheet-active-line",
  },
  {
    label: "sheet/operator-word on band",
    fg: "--color-sheet-operator-word",
    bg: "--color-sheet-line-band",
  },
  {
    label: "sheet/operator-word on active line",
    fg: "--color-sheet-operator-word",
    bg: "--color-sheet-active-line",
  },
  {
    label: "sheet/silenced on band",
    fg: "--color-sheet-silenced",
    bg: "--color-sheet-line-band",
  },
  { label: "sheet/percent on surface", fg: "--color-sheet-percent", bg: SURFACE_BG },
  { label: "sheet/equals-result on surface", fg: "--color-sheet-equals-result", bg: SURFACE_BG },

  { label: "text/primary on sheet", fg: "--color-text-primary", bg: SHEET_BG },
  { label: "text/primary on surface", fg: "--color-text-primary", bg: SURFACE_BG },
  { label: "text/secondary on body", fg: "--color-text-secondary", bg: BODY_BG },
  { label: "text/tertiary on body", fg: "--color-text-tertiary", bg: BODY_BG },
  { label: "text/secondary on surface", fg: "--color-text-secondary", bg: SURFACE_BG },
  { label: "text/tertiary on surface", fg: "--color-text-tertiary", bg: SURFACE_BG },
  { label: "text/placeholder on field", fg: "--color-text-placeholder", bg: "--color-field-bg" },
  {
    label: "text/secondary on row-hover",
    fg: "--color-text-secondary",
    bg: "--color-row-hover-bg",
  },
  {
    label: "Brand ink on tint",
    fg: "--color-brand-ink",
    bg: "--color-brand-tint",
  },
  {
    label: "Brand ink on New Sheet",
    fg: "--color-brand-ink",
    bg: "--color-field-bg",
  },
  { label: "Brand links on body", fg: "--color-brand-ink", bg: BODY_BG },
  { label: "text/on-accent on accent", fg: "--color-text-on-accent", bg: "--color-accent" },
  { label: "accent as text on body", fg: "--color-accent", bg: BODY_BG },
  { label: "accent as text on surface", fg: "--color-accent", bg: SURFACE_BG },
  { label: "accent as text on panel", fg: "--color-accent", bg: PANEL_BG },
  {
    label: "text/on-destructive on destructive",
    fg: "--color-text-on-destructive",
    bg: "--color-destructive",
  },
  { label: "panel/text-primary", fg: "--color-text-on-panel-primary", bg: PANEL_BG },
  { label: "panel/text", fg: "--color-text-on-panel", bg: PANEL_BG },
  { label: "panel/text-secondary", fg: "--color-text-on-panel-secondary", bg: PANEL_BG },
  { label: "panel/icon", fg: "--color-panel-icon", bg: PANEL_BG },
  {
    label: "panel/text on hover-bg",
    fg: "--color-text-on-panel",
    bg: "--color-panel-hover-bg",
  },
  {
    label: "panel/text-primary on highlight",
    fg: "--color-text-on-panel-primary",
    bg: "--color-panel-highlight",
  },
  {
    label: "panel/text-primary on outline",
    fg: "--color-text-on-panel-primary",
    bg: "--color-panel-outline",
  },
  {
    label: "panel/text on accent-subtle",
    fg: "--color-text-on-panel",
    bg: "--color-accent-subtle",
  },
  { label: "password count/short", fg: "--color-state-error", bg: "--color-panel-bg" },
  { label: "password count/minimum", fg: "--color-password-count-minimum", bg: "--color-panel-bg" },
  { label: "password count/long", fg: "--color-password-count-long", bg: "--color-panel-bg" },
  { label: "state/error on error-bg", fg: "--color-state-error", bg: "--color-state-error-bg" },
  {
    label: "state/success on success-bg",
    fg: "--color-state-success",
    bg: "--color-state-success-bg",
  },
  {
    label: "state/warning on warning-bg",
    fg: "--color-state-warning",
    bg: "--color-state-warning-bg",
  },
  { label: "state/muted-text", fg: "--color-state-muted-text", bg: "--color-state-muted-bg" },

  { label: "focus ring on sheet", fg: "--color-focus-ring", bg: SHEET_BG, threshold: AA_NON_TEXT },
  {
    label: "focus ring on surface",
    fg: "--color-focus-ring",
    bg: SURFACE_BG,
    threshold: AA_NON_TEXT,
  },
  { label: "focus ring on panel", fg: "--color-focus-ring", bg: PANEL_BG, threshold: AA_NON_TEXT },
  {
    label: "caret on sheet",
    fg: "--color-caret",
    bg: SHEET_BG,
    threshold: AA_NON_TEXT,
  },
];

function measurePair(pair: Pair, theme: Theme) {
  const fgSource = roles.get(pair.fg);
  const bgSource = roles.get(pair.bg);
  if (fgSource === undefined || bgSource === undefined) {
    return { ratio: null, note: "missing token" as const };
  }
  const fg = resolve(fgSource === "inherit" ? roles.get("--color-text-primary")! : fgSource, theme);
  const bg = resolve(bgSource, theme);
  if (fg === null || bg === null) return { ratio: null, note: "unresolvable" as const };
  return { ratio: contrast(fg, bg), note: null };
}

let failures = 0;
const rows: string[] = [];

for (const pair of PAIRS) {
  const threshold = pair.threshold ?? AA_TEXT;
  const light = measurePair(pair, "light");
  const dark = measurePair(pair, "dark");
  const format = (result: ReturnType<typeof measurePair>) =>
    result.ratio === null ? (result.note ?? "?") : result.ratio.toFixed(2);
  const passes = (result: ReturnType<typeof measurePair>) =>
    result.ratio !== null && result.ratio >= threshold;
  const ok = passes(light) && passes(dark);
  if (!ok) failures += 1;
  rows.push(
    `${ok ? "  " : "!!"} ${pair.label.padEnd(34)} light ${format(light).padStart(7)}  dark ${format(dark).padStart(7)}   (needs ${threshold})`,
  );
}

console.log("Contrast — WCAG 2.1, measured from the token files\n");
console.log(rows.join("\n"));
console.log(
  `\n${PAIRS.length - failures}/${PAIRS.length} pairs pass in both themes.` +
    (failures > 0 ? `  ${failures} FAILING.` : ""),
);

if (failures > 0) process.exitCode = 1;
