import { chromium } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const PUBLIC = fileURLToPath(new URL("../public/", import.meta.url));
const logo = readFileSync(new URL("../src/assets/logo.svg", import.meta.url), "utf8");
const [tile, zero] = Array.from(logo.matchAll(/<path [^>]* d="([^"]+)"/g), (match) => match[1]);
if (!tile || !zero) throw new Error("Expected tile and zero paths in logo.svg");

const PAPER = "#f3f3f5";
const browser = await chromium.launch();
const page = await browser.newPage({ colorScheme: "light" });
for (const file of ["palette", "colors"]) {
  await page.addStyleTag({
    path: fileURLToPath(new URL(`../src/shared/styles/vars/${file}.css`, import.meta.url)),
  });
}

const [ACCENT, lightIcon, darkIcon] = await page.evaluate(() => {
  const canvas = document.createElement("canvas");
  document.body.append(canvas);
  const context = canvas.getContext("2d")!;
  function resolveColor(token: string, scheme: "light" | "dark") {
    canvas.style.color = `var(${token})`;
    document.documentElement.style.colorScheme = scheme;
    context.fillStyle = getComputedStyle(canvas).color;
    context.fillRect(0, 0, 1, 1);
    const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
    return `rgb(${r}, ${g}, ${b})`;
  }
  return [
    resolveColor("--color-brand-ink", "light"),
    resolveColor("--color-favicon", "light"),
    resolveColor("--color-favicon", "dark"),
  ];
});
await page.close();
if (!ACCENT || !lightIcon || !darkIcon) throw new Error("Missing brand colors");
const INK = "#2e3138";

const MARK = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" role="img" aria-label="Calcout"><path fill="${ACCENT}" fill-rule="evenodd" d="${tile}Z${zero}"/></svg>`;
const fallback = MARK.replace(ACCENT, lightIcon);
const favicon = fallback.replace(
  "<path",
  `<style>@media (prefers-color-scheme: dark) { path { fill: ${darkIcon}; } }</style><path`,
);
writeFileSync(PUBLIC + "favicon.svg", favicon + "\n");

async function shoot(html: string, width: number, height: number, out?: string) {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  await page.setContent(
    `<!doctype html><meta charset="utf-8">
     <style>
       html,body { margin:0; padding:0; width:${width}px; height:${height}px; }
       body { display:grid; place-items:center; overflow:hidden; }
       svg { display:block; }
       * { -webkit-font-smoothing: antialiased; }
     </style>${html}`,
    { waitUntil: "load" },
  );
  await page.waitForTimeout(120);
  const buffer = await page.screenshot({ omitBackground: true });
  if (out) {
    writeFileSync(PUBLIC + out, buffer);
    console.log("wrote", out, `${width}×${height}`);
  }
  await context.close();
  return buffer;
}

function plain(size: number, mark = MARK) {
  return `<body style="background:transparent">${mark.replace("<svg ", `<svg width="${size}" height="${size}" `)}</body>`;
}

const GLYPH_BOX = { x: 34, y: 12, w: 132, h: 176 };
const GLYPH = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${GLYPH_BOX.x} ${GLYPH_BOX.y} ${GLYPH_BOX.w} ${GLYPH_BOX.h}"><path fill="#fff" d="${zero}"/></svg>`;

function glyph(width: number) {
  return GLYPH.replace(
    "<svg ",
    `<svg width="${width}" height="${Math.round((width * GLYPH_BOX.h) / GLYPH_BOX.w)}" `,
  );
}

/** An Android launcher can crop a maskable icon to any shape. Only the 80% safe zone is sure to stay visible. */
function maskable(size: number) {
  return `<body style="background:${ACCENT}">${glyph(Math.round(size * 0.42))}</body>`;
}

function appleTouch(size: number) {
  return `<body style="background:${ACCENT}">${glyph(Math.round(size * 0.5))}</body>`;
}

function ogCard() {
  return `<body style="background:${PAPER};font-family:ui-sans-serif,system-ui,-apple-system,sans-serif;display:block;box-sizing:border-box;padding:0 88px">
    <div style="display:flex;gap:56px;align-items:center;height:100%">
      <div style="flex:0 0 auto">${MARK.replace("<svg ", `<svg width="200" height="200" `)}</div>
      <div style="min-width:0">
        <div style="font-size:80px;font-weight:600;letter-spacing:-0.02em;color:${INK};line-height:1.05">Calcout</div>
        <div style="font-size:34px;color:${INK};opacity:.62;margin-top:18px;line-height:1.35">
          A notepad calculator that runs entirely in your browser.<br>Exact decimals, offline, no server, no account.
        </div>
        <div style="margin-top:38px;font-family:ui-monospace,'SF Mono',Menlo,monospace;font-size:30px;color:${INK};opacity:.55">
          3 coffees at 4.50 &nbsp;<span style="color:${ACCENT};opacity:1">= 13.50</span>
        </div>
      </div>
    </div>
  </body>`;
}

await shoot(plain(192), 192, 192, "icons/icon-192.png");
await shoot(plain(512), 512, 512, "icons/icon-512.png");
await shoot(maskable(512), 512, 512, "icons/icon-512-maskable.png");
await shoot(appleTouch(180), 180, 180, "icons/apple-touch-icon.png");
await shoot(ogCard(), 1200, 630, "calcout-og-image.png");

/* Chromium cannot export ICO. An ICO entry can hold a full PNG, so the file is a 6-byte header, one 16-byte entry, and the PNG bytes. */
const png32 = await shoot(plain(32, fallback), 32, 32);
const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0); // reserved
header.writeUInt16LE(1, 2); // type: icon
header.writeUInt16LE(1, 4); // one image
const entry = Buffer.alloc(16);
entry.writeUInt8(32, 0); // width
entry.writeUInt8(32, 1); // height
entry.writeUInt8(0, 2); // palette size: none
entry.writeUInt8(0, 3); // reserved
entry.writeUInt16LE(1, 4); // color planes
entry.writeUInt16LE(32, 6); // bits per pixel
entry.writeUInt32LE(png32.length, 8);
entry.writeUInt32LE(header.length + entry.length, 12);
writeFileSync(PUBLIC + "favicon.ico", Buffer.concat([header, entry, png32]));
console.log("wrote favicon.ico 32×32");

await browser.close();
