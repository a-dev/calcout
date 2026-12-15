import { createHash } from "node:crypto";
import { readFile, readdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join, relative, sep } from "node:path";
import { spawnSync } from "node:child_process";

import { base } from "../build.config.mjs";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const astro = join(root, "node_modules", "astro", "bin", "astro.mjs");
// Astro writes static output to dist/ also when the site has a base path.
const output = join(root, "dist");
const workerName = "service-worker.js";

const build = spawnSync(process.execPath, [astro, "build"], {
  cwd: root,
  stdio: "inherit",
  env: process.env,
});

if (build.status !== 0) process.exit(build.status ?? 1);

async function filesIn(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = await Promise.all(
    entries.map(async (entry) => {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) return filesIn(path);
      return entry.isFile() ? [path] : [];
    }),
  );
  return files.flat();
}

const files = (await filesIn(output))
  .map((file) => relative(output, file).split(sep).join("/"))
  .filter((file) => file !== workerName && file !== "eff-large-2016.txt")
  .sort();

const contentHashes = await Promise.all(
  files.map(async (file) => {
    const content = await readFile(join(output, file));
    return [file, createHash("sha256").update(content).digest("hex")];
  }),
);
const worker = await readFile(new URL("./service-worker.js", import.meta.url), "utf8");
const cachePrefix = `calcout:${encodeURIComponent(base)}:`;
const version = createHash("sha256")
  .update(JSON.stringify(contentHashes))
  .update(worker)
  .digest("hex");
const manifest = {
  base,
  cachePrefix,
  cacheName: cachePrefix + version,
  urls: files.map((file) => base + file),
};

await writeFile(
  join(output, workerName),
  `const BUILD = ${JSON.stringify(manifest)};\n\n${worker}`,
);
