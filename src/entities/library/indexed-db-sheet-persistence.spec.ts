import { Effect, Exit } from "effect";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { createSheet, type Sheet } from "../sheet";
import { IndexedDbSheetPersistence } from "./indexed-db-sheet-persistence";
import {
  LibraryConflict,
  LibraryOpenFailed,
  LibraryReadFailed,
  LibraryUnavailable,
  LibraryVersionTooNew,
  LibraryWriteFailed,
} from "./library-errors";
import { SheetPersistence } from "./persistence";

const { openDB } = vi.hoisted(() => ({
  openDB: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
}));
vi.mock("idb", () => ({ openDB }));

const open = Effect.flatMap(SheetPersistence, Effect.succeed).pipe(
  Effect.provide(IndexedDbSheetPersistence),
);

function fakeDatabase(stored: Sheet | undefined) {
  const done = Promise.withResolvers<void>();
  const put = vi.fn<(sheet: Sheet) => Promise<void>>(async () => {});
  const database = {
    getAll: vi.fn<() => Promise<unknown[]>>(async () => (stored ? [stored] : [])),
    add: vi.fn<(name: string, sheet: Sheet) => Promise<void>>(async () => {}),
    delete: vi.fn<(name: string, id: string) => Promise<void>>(async () => {}),
    transaction: () => ({ store: { get: async () => stored, put }, done: done.promise }),
  };
  openDB.mockResolvedValue(database);
  return { database, put, done };
}

async function storage() {
  return Effect.runPromise(open);
}

beforeEach(() => vi.stubGlobal("indexedDB", {}));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

test("fails with LibraryUnavailable when the browser has no IndexedDB", async () => {
  vi.stubGlobal("indexedDB", undefined);
  expect(await Effect.runPromiseExit(open)).toEqual(Exit.fail(new LibraryUnavailable({})));
  expect(openDB).not.toHaveBeenCalled();
});

test.each([
  ["SecurityError", LibraryUnavailable],
  ["VersionError", LibraryVersionTooNew],
  ["UnknownError", LibraryOpenFailed],
] as const)("maps an open rejected with %s to its error", async (name, Expected) => {
  const cause = new DOMException("Open failed", name);
  openDB.mockRejectedValue(cause);
  expect(await Effect.runPromise(Effect.flip(open))).toEqual(new Expected({ cause }));
});

test("fails a listing with LibraryReadFailed", async () => {
  const { database } = fakeDatabase(undefined);
  const cause = new Error("getAll failed");
  database.getAll.mockRejectedValue(cause);
  const store = await storage();
  expect(await Effect.runPromise(Effect.flip(store.list()))).toEqual(
    new LibraryReadFailed({ cause }),
  );
});

test("fails an add, a delete, and a bulk write with LibraryWriteFailed", async () => {
  const { database, put } = fakeDatabase(undefined);
  const cause = new DOMException("Full", "QuotaExceededError");
  database.add.mockRejectedValue(cause);
  database.delete.mockRejectedValue(cause);
  put.mockRejectedValue(cause);
  const store = await storage();
  const failed = new LibraryWriteFailed({ cause });
  expect(await Effect.runPromise(Effect.flip(store.put(createSheet())))).toEqual(failed);
  expect(await Effect.runPromise(Effect.flip(store.delete("id")))).toEqual(failed);
  expect(await Effect.runPromise(Effect.flip(store.putAll([createSheet()])))).toEqual(failed);
});

test("fails a compare-and-write with LibraryConflict when the stored version moved", async () => {
  const stored = createSheet("Remote", "2025-01-02T00:00:00.000Z");
  const { put, done } = fakeDatabase(stored);
  done.resolve();
  const store = await storage();
  const local = { ...stored, updatedAt: "2025-01-03T00:00:00.000Z" };
  expect(
    await Effect.runPromise(Effect.flip(store.put(local, "2025-01-01T00:00:00.000Z"))),
  ).toEqual(new LibraryConflict({ current: stored }));
  expect(put).not.toHaveBeenCalled();
});

test("reports a compare-and-write as saved only after the transaction completes", async () => {
  const stored = createSheet("Stored", "2025-01-01T00:00:00.000Z");
  const { put, done } = fakeDatabase(stored);
  const store = await storage();
  const local = { ...stored, updatedAt: "2025-01-02T00:00:00.000Z" };
  let settled = false;
  const saving = Effect.runPromise(store.put(local, stored.updatedAt)).then(() => (settled = true));
  await vi.waitFor(() => expect(put).toHaveBeenCalledExactlyOnceWith(local));
  await Promise.resolve();
  expect(settled).toBe(false);
  done.resolve();
  await saving;
  expect(settled).toBe(true);
});

test("clean leaves unreadable or concurrently updated records untouched", async () => {
  const sheet = createSheet("Original", "2025-01-01T00:00:00.000Z");
  const clear = vi.fn<() => void>();
  const getAll = vi.fn<() => Promise<unknown[]>>();
  openDB.mockResolvedValue({
    transaction: () => ({
      store: { getAll, clear, add: vi.fn<() => void>() },
      done: Promise.resolve(),
    }),
  });
  const store = await storage();
  for (const records of [
    [null],
    [{ ...sheet, updatedAt: "2025-01-02T00:00:00.000Z" }],
    [sheet, createSheet()],
  ]) {
    getAll.mockResolvedValueOnce(records);
    expect(
      await Effect.runPromise(Effect.flip(store.clean([sheet], createSheet()))),
    ).toBeInstanceOf(LibraryWriteFailed);
  }
  expect(clear).not.toHaveBeenCalled();
});
