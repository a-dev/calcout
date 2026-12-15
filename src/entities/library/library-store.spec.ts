import { Effect } from "effect";
import { assert, afterEach, expect, test, vi } from "vitest";

import { createLine, createSheet, sheetSource, type Sheet } from "../sheet";
import {
  LibraryConflict,
  LibraryOpenFailed,
  LibraryReadFailed,
  LibraryUnavailable,
  LibraryVersionTooNew,
  LibraryWriteFailed,
  type LibraryOpenError,
} from "./library-errors";
import type { SheetPersistence, StoredSheetList } from "./persistence";

type SheetStorage = SheetPersistence["Service"];

const unusedStorage: SheetStorage = {
  list: () => Effect.die("unused"),
  put: () => Effect.die("unused"),
  putAll: () => Effect.die("unused"),
  clean: () => Effect.die("unused"),
  delete: () => Effect.die("unused"),
};

type PromiseStorage = {
  list(): Promise<StoredSheetList>;
  put(
    sheet: Sheet,
    expectedUpdatedAt?: string,
  ): Promise<{ kind: "saved" } | { kind: "conflict"; current: Sheet | undefined }>;
  putAll(sheets: Sheet[]): Promise<void>;
  delete(id: string): Promise<void>;
};

const { openPersistence } = vi.hoisted(() => ({
  openPersistence: vi.fn<() => Effect.Effect<SheetStorage, LibraryOpenError>>(),
}));

vi.mock("./indexed-db-sheet-persistence", async () => {
  const { Effect: E, Layer: L } = await import("effect");
  const { SheetPersistence: Service } = await import("./persistence");
  return { IndexedDbSheetPersistence: L.effect(Service, E.suspend(openPersistence)) };
});
vi.mock("../../shared/storage", () => ({
  readStorageValue: () => null,
  writeStorageValue: () => undefined,
}));

function fromPromises(storage: PromiseStorage): SheetStorage {
  const write = (cause: unknown) => new LibraryWriteFailed({ cause });
  return {
    list: () =>
      Effect.tryPromise({
        try: () => storage.list(),
        catch: (cause) => new LibraryReadFailed({ cause }),
      }),
    put: (sheet, expected) =>
      Effect.tryPromise({ try: () => storage.put(sheet, expected), catch: write }).pipe(
        Effect.flatMap((outcome) =>
          outcome.kind === "conflict"
            ? Effect.fail(new LibraryConflict({ current: outcome.current }))
            : Effect.void,
        ),
      ),
    putAll: (sheets) => Effect.tryPromise({ try: () => storage.putAll(sheets), catch: write }),
    clean: unusedStorage.clean,
    delete: (id) => Effect.tryPromise({ try: () => storage.delete(id), catch: write }),
  };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetModules();
  vi.resetAllMocks();
});

async function start({
  sheets = [createSheet("Original"), createSheet("Other Sheet")],
  holdFirstWrite = false,
  failFirstWrite = false,
  holdSecondWrite = false,
} = {}) {
  const records = new Map(sheets.map((sheet) => [sheet.id, sheet]));
  const held = Promise.withResolvers<void>();
  const secondWrite = Promise.withResolvers<void>();
  const put = vi.fn<PromiseStorage["put"]>().mockImplementation(async (sheet, expected) => {
    if (put.mock.calls.length === 1) {
      if (holdFirstWrite) await held.promise;
      if (failFirstWrite) throw new Error("Write failed");
    }
    if (put.mock.calls.length === 2 && holdSecondWrite) await secondWrite.promise;
    const current = records.get(sheet.id);
    if (current?.updatedAt !== expected) return { kind: "conflict", current };
    records.set(sheet.id, sheet);
    return { kind: "saved" };
  });
  const remove = vi.fn<PromiseStorage["delete"]>(async (id) => {
    records.delete(id);
  });
  openPersistence.mockReturnValue(
    Effect.succeed(
      fromPromises({
        put,
        delete: remove,
        list: async () => ({
          sheets: [...records.values()],
          hasUnreadableSchema: false,
          hasMalformedRecords: false,
        }),
        putAll: async () => {},
      }),
    ),
  );
  const { store, window } = await startStore();
  await vi.waitFor(() => expect(store.snapshot().selected).not.toBeNull());

  return { store, records, put, remove, held, secondWrite, window };
}

async function startStore() {
  const window = new EventTarget();
  vi.stubGlobal("window", window);
  vi.stubGlobal("document", new EventTarget());
  const { libraryStore: store } = await import("./library-store");
  store.start();
  return { store, window };
}

test("commits the latest edit after switching Sheets with a write in flight", async () => {
  const { store, records, put, held, window } = await start({ holdFirstWrite: true });
  const [selected, other] = store.snapshot().sheets;
  expect(selected && other).toBeTruthy();
  if (!selected || !other) return;
  store.replaceLines([createLine("First edit")]);
  window.dispatchEvent(new Event("pagehide"));
  store.replaceLines([createLine("Latest edit")]);
  store.open(other.id);
  window.dispatchEvent(new Event("pagehide"));
  expect(put).toHaveBeenCalledTimes(1);
  held.resolve();
  await vi.waitFor(() => {
    const written = records.get(selected.id);
    expect(written && sheetSource(written)).toBe("Latest edit");
  });
  expect(put).toHaveBeenCalledTimes(2);
  expect(store.snapshot().sheets).toHaveLength(2);

  vi.resetModules();
  const { store: reloaded } = await start({ sheets: [...records.values()] });
  expect(reloaded.snapshot().sheets.find((sheet) => sheet.id === selected.id)?.lines[0]?.text).toBe(
    "Latest edit",
  );
});

test("exports and retries the latest edit when a save fails after switching Sheets", async () => {
  const { store, records, held, window } = await start({
    holdFirstWrite: true,
    failFirstWrite: true,
  });
  const [selected, other] = store.snapshot().sheets;
  expect(selected && other).toBeTruthy();
  if (!selected || !other) return;
  store.replaceLines([createLine("First edit")]);
  window.dispatchEvent(new Event("pagehide"));
  store.replaceLines([createLine("Latest edit")]);
  store.open(other.id);
  held.resolve();

  await vi.waitFor(() =>
    expect(store.snapshot().outcomes.some((outcome) => outcome.kind === "save-failed")).toBe(true),
  );
  const outcome = store.snapshot().outcomes.find((item) => item.kind === "save-failed");
  expect(outcome?.kind === "save-failed" && outcome.sheet.lines[0]?.text).toBe("Latest edit");

  store.retrySave(selected.id);
  await vi.waitFor(() => expect(records.get(selected.id)?.lines[0]?.text).toBe("Latest edit"));
  expect(store.snapshot().selected?.id).toBe(other.id);
  expect(store.snapshot().outcomes.some((outcome) => outcome.kind === "save-succeeded")).toBe(true);
});

test("deletes a Sheet after its in-flight write and saves the latest replacement", async () => {
  const selected = createSheet("Original");
  const { store, records, put, remove, held, window } = await start({
    sheets: [selected],
    holdFirstWrite: true,
  });
  store.replaceLines([createLine("Pending edit")]);
  window.dispatchEvent(new Event("pagehide"));
  store.delete(selected.id);
  const replacement = store.snapshot().selected;
  store.replaceLines([createLine("Replacement edit")]);
  window.dispatchEvent(new Event("pagehide"));
  expect(remove).not.toHaveBeenCalled();
  held.resolve();
  await vi.waitFor(() => {
    expect(records.has(selected.id)).toBe(false);
    expect([...records.values()].map(sheetSource)).toEqual(["Replacement edit"]);
  });
  expect(put.mock.calls.filter(([sheet]) => sheet.id === selected.id)).toHaveLength(1);
  expect(remove).toHaveBeenCalledExactlyOnceWith(selected.id);
  expect(replacement?.id).toBe(store.snapshot().selected?.id);
});

async function createConflictDuringEdit(failFollowUp = false) {
  const original = createSheet("Original", "2025-01-01T00:00:00.000Z");
  const other = createSheet("Other Sheet", "2024-01-01T00:00:00.000Z");
  const { store, records, put, held, secondWrite, window } = await start({
    sheets: [original, other],
    holdFirstWrite: true,
    holdSecondWrite: true,
  });
  const remote = {
    ...original,
    updatedAt: "2025-01-02T00:00:00.000Z",
    lines: [createLine("Remote edit")],
  };
  records.set(original.id, remote);
  store.replaceLines([createLine("First local edit")]);
  window.dispatchEvent(new Event("pagehide"));
  store.replaceLines([createLine("Edit during conflict detection")]);
  held.resolve();
  await vi.waitFor(() => expect(put).toHaveBeenCalledTimes(2));
  expect(put.mock.calls[1]?.[0].lines[0]?.text).toBe("Edit during conflict detection");

  store.replaceLines([createLine("Edit during copy creation")]);
  store.open(other.id);
  if (failFollowUp) put.mockRejectedValueOnce(new Error("Write failed"));
  secondWrite.resolve();
  return { store, records, put, original, remote, other };
}

test("moves edits made during conflict detection and copy creation onto one copy", async () => {
  const { store, records, put, original, remote, other } = await createConflictDuringEdit();
  await vi.waitFor(() => {
    expect([...records.values()].map(sheetSource)).toEqual([
      "Remote edit",
      "Other Sheet",
      "Edit during copy creation",
    ]);
  });
  expect(store.snapshot().sheets.find((sheet) => sheet.id === original.id)).toEqual(remote);
  expect(store.snapshot().selected?.id).toBe(other.id);
  expect(store.snapshot().outcomes.some((item) => item.kind === "conflict-copy-saved")).toBe(true);
  expect(put.mock.calls[1]?.[0].id).toBe(put.mock.calls[2]?.[0].id);
});

test("keeps intervening edits available for retry when the conflict copy update fails", async () => {
  const { store, records, put, other } = await createConflictDuringEdit(true);
  await vi.waitFor(() =>
    expect(store.snapshot().outcomes).toContainEqual(
      expect.objectContaining({ kind: "save-failed" }),
    ),
  );
  const outcomes = store.takeOutcomes();
  expect(outcomes.some((item) => item.kind === "conflict-copy-saved")).toBe(false);
  const copy = put.mock.calls[1]?.[0];
  assert.isDefined(copy);
  const failure = outcomes.find((item) => item.kind === "save-failed");
  expect(failure?.sheet).toMatchObject({
    id: copy.id,
    lines: [{ text: "Edit during copy creation" }],
  });
  expect(store.snapshot().sheets.find((sheet) => sheet.id === copy.id)).toEqual(failure?.sheet);
  expect(records.get(copy.id)).toEqual(copy);
  store.retrySave(copy.id);

  await vi.waitFor(() => expect(records.get(copy.id)).toEqual(failure?.sheet));
  expect(store.snapshot().selected?.id).toBe(other.id);
  expect(store.snapshot().outcomes).toContainEqual(
    expect.objectContaining({ kind: "save-succeeded", sheetId: copy.id }),
  );
});

test.each([
  ["no IndexedDB", new LibraryUnavailable({})],
  ["a failed open", new LibraryOpenFailed({ cause: new DOMException("Denied", "UnknownError") })],
  ["a newer database", new LibraryVersionTooNew({ cause: new DOMException("", "VersionError") })],
])("falls back to a Sheet in this tab after %s", async (_, error) => {
  openPersistence.mockReturnValue(Effect.fail(error));
  const { store } = await startStore();
  await vi.waitFor(() => expect(store.snapshot().ready).toBe(true));
  expect(store.snapshot()).toMatchObject({ storageStatus: "unavailable", sheets: [{}] });
  expect(store.snapshot().outcomes).toMatchObject([{ kind: "boot-failed", error }]);
});

test("reports a failed listing as its own boot step", async () => {
  const cause = new Error("getAll failed");
  openPersistence.mockReturnValue(
    Effect.succeed({
      ...unusedStorage,
      list: () => Effect.fail(new LibraryReadFailed({ cause })),
    }),
  );
  const { store } = await startStore();
  await vi.waitFor(() => expect(store.snapshot().ready).toBe(true));
  expect(store.snapshot().outcomes).toEqual([
    { id: 1, kind: "boot-failed", error: new LibraryReadFailed({ cause }) },
  ]);
});

test("reports a failed first Sheet seed as its own boot step", async () => {
  const cause = new LibraryWriteFailed({ cause: new DOMException("", "QuotaExceededError") });
  openPersistence.mockReturnValue(
    Effect.succeed({
      ...unusedStorage,
      list: () =>
        Effect.succeed({ sheets: [], hasUnreadableSchema: false, hasMalformedRecords: false }),
      put: () => Effect.fail(cause),
    }),
  );
  const { store } = await startStore();
  await vi.waitFor(() => expect(store.snapshot().ready).toBe(true));
  expect(store.snapshot().storageStatus).toBe("unavailable");
  expect(store.snapshot().outcomes).toMatchObject([
    { id: 1, kind: "boot-failed", error: { _tag: "LibrarySeedFailed", cause } },
  ]);
});

test("fails a flush with LibraryWriteFailed and keeps the edit in memory", async () => {
  const { store, records } = await start({ failFirstWrite: true });
  const selected = store.snapshot().selected!;
  store.replaceLines([createLine("Unsaved edit")]);
  expect(await Effect.runPromise(Effect.flip(store.flush()))).toEqual(
    new LibraryWriteFailed({ cause: new Error("Write failed") }),
  );
  expect(sheetSource(store.snapshot().selected!)).toBe("Unsaved edit");
  expect(records.get(selected.id)).toEqual(selected);
  await Effect.runPromise(store.flush());
  expect(records.get(selected.id) && sheetSource(records.get(selected.id)!)).toBe("Unsaved edit");
});

test("debounces autosave until edits pause", async () => {
  const { store, records, put } = await start();
  const selected = store.snapshot().selected!;
  vi.useFakeTimers();
  store.replaceLines([createLine("First")]);
  await vi.advanceTimersByTimeAsync(400);
  store.replaceLines([createLine("Second")]);
  await vi.advanceTimersByTimeAsync(400);
  expect(put).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(100);
  expect(put).toHaveBeenCalledOnce();
  expect(sheetSource(records.get(selected.id)!)).toBe("Second");
});
