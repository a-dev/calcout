import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";

import { choosePassphrase } from "./passphrase";

const words = readFileSync("public/eff-large-2016.txt", "utf8").trim().split("\n");

it("ships 7,776 distinct words without whitespace", () => {
  expect(words).toHaveLength(7776);
  expect(new Set(words).size).toBe(7776);
  expect(words.every((word) => /^[a-z-]+$/u.test(word))).toBe(true);
});

it("rejects out-of-range draws and allows repeated words", () => {
  const draws = [62208, 65535, 0, 7776, 62207, 1, 2, 3, 4];
  const random = vi.spyOn(crypto, "getRandomValues").mockImplementation((array) => {
    if (!(array instanceof Uint16Array) || !draws.length) throw new Error("Unexpected draw");
    array[0] = draws.shift()!;
    return array;
  });
  try {
    expect(choosePassphrase(words).split(" ")).toEqual([
      words[0],
      words[0],
      words[7775],
      ...words.slice(1, 5),
    ]);
    expect(draws).toHaveLength(0);
  } finally {
    random.mockRestore();
  }
});
