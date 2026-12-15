import { Effect } from "effect";

import { withBase } from "@/shared/lib/routing";

const WORD_COUNT = 7776;
const DIGEST = "bVV/BpOVj7XmULaLW+5YXrgs9NoyllUFx4npJHQ7xSI=";
let words: string[] | undefined;

async function readWords(response: Response) {
  const bytes = await response.arrayBuffer();
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  if (btoa(String.fromCharCode(...new Uint8Array(hash))) !== DIGEST) {
    throw new Error("Unexpected word list");
  }
  return new TextDecoder().decode(bytes).trim().split("\n");
}

async function loadWords() {
  const url = withBase("eff-large-2016.txt");
  const cache = await globalThis.caches
    ?.open(`calcout-words:${import.meta.env.BASE_URL}`)
    .catch(() => undefined);
  const cached = await cache?.match(url).catch(() => undefined);
  if (cached) {
    const list = await readWords(cached).catch(() => undefined);
    if (list) return list;
  }
  const response = await fetch(url);
  if (!response.ok) throw new Error("Word list unavailable");
  const list = await readWords(response.clone());
  await cache?.put(url, response).catch(() => undefined);
  return list;
}

export function choosePassphrase(list: readonly string[]): string {
  if (list.length !== WORD_COUNT) throw new Error("Incomplete word list");
  const limit = Math.floor(65536 / WORD_COUNT) * WORD_COUNT;
  const draw = new Uint16Array(1);
  const selected: string[] = [];
  while (selected.length < 7) {
    const value = crypto.getRandomValues(draw)[0]!;
    if (value < limit) selected.push(list[value % WORD_COUNT]!);
  }
  return selected.join(" ");
}

export function generatePassphrase() {
  return Effect.tryPromise(async () => {
    words ??= await loadWords();
    return choosePassphrase(words);
  });
}
