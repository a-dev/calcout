import { Effect, Fiber, Result } from "effect";

import { readStorageValue, writeStorageValue } from "../../shared/storage";
import {
  createSheet,
  derivedTitle,
  duplicateSheet,
  clampSheetFontSize,
  withDisplaySettings,
  withLineIdentities,
  withTitle,
  DEMO_SHEET_SOURCE,
  type Line,
  type Sheet,
} from "../sheet";
import { IndexedDbSheetPersistence } from "./indexed-db-sheet-persistence";
import { ensureNonEmptyLibrary, sortedSheets, upsertSheet } from "./library";
import {
  LibrarySeedFailed,
  LibraryUnavailable,
  LibraryWriteFailed,
  type LibraryBootError,
} from "./library-errors";
import { SheetPersistence, type StoredSheetList } from "./persistence";

const LAST_OPEN_SHEET_KEY = "calcout.last-open-sheet";
const AUTOSAVE_DELAY_MS = 500;
const STORAGE_WARNING_RATIO = 0.8;

export type StorageStatus =
  | "checking"
  | "persistent"
  | "evictable"
  | "unavailable"
  | "requesting"
  | "denied"
  | "failed";

export type LibraryOutcome =
  | { id: number; kind: "boot-failed"; error: LibraryBootError }
  | { id: number; kind: "malformed-records"; present: boolean }
  | { id: number; kind: "refresh-failed" }
  | { id: number; kind: "storage-nearly-full" }
  | { id: number; kind: "save-failed"; sheet: Sheet }
  | { id: number; kind: "save-succeeded"; sheetId: string }
  | { id: number; kind: "conflict-copy-saved" }
  | { id: number; kind: "delete-failed" };

export type LibrarySnapshot = {
  sheets: readonly Sheet[];
  selected: Sheet | null;
  ready: boolean;
  hasUnreadableSchema: boolean;
  storageStatus: StorageStatus;
  storageNearlyFull: boolean;
  outcomes: readonly LibraryOutcome[];
  opens: number;
};

type LibraryOutcomeInput = LibraryOutcome extends infer Outcome
  ? Outcome extends LibraryOutcome
    ? Omit<Outcome, "id">
    : never
  : never;

type SheetStorage = SheetPersistence["Service"];

type Booted = { store: SheetStorage; loaded: StoredSheetList; initial: Sheet[]; canSeed: boolean };

const EMPTY_SNAPSHOT: LibrarySnapshot = {
  sheets: [],
  selected: null,
  ready: false,
  hasUnreadableSchema: false,
  storageStatus: "checking",
  storageNearlyFull: false,
  outcomes: [],
  opens: 0,
};

function addSheet(store: SheetStorage, sheet: Sheet): Effect.Effect<void, LibraryWriteFailed> {
  return store
    .put(sheet)
    .pipe(
      Effect.catchTag("LibraryConflict", (conflict) =>
        Effect.fail(new LibraryWriteFailed({ cause: conflict })),
      ),
    );
}

class LibraryStore {
  #state: LibrarySnapshot = EMPTY_SNAPSHOT;
  #listeners = new Set<() => void>();
  #persistence: SheetStorage | null = null;
  #channel: BroadcastChannel | null = null;
  #storedVersions = new Map<string, string>();
  #pending = new Map<string, Sheet>();
  #writes = new Map<string, Fiber.Fiber<void, LibraryWriteFailed>>();
  #deletedIds = new Set<string>();
  #autosave: Fiber.Fiber<void> | null = null;
  #refresh: Fiber.Fiber<void> | null = null;
  #started = false;
  #storageRevision = 0;
  #nextOutcomeId = 0;
  #hasMalformedRecords = false;
  #durabilityRevision = 0;

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  snapshot = (): LibrarySnapshot => this.#state;

  #report(outcome: LibraryOutcomeInput): void {
    this.#set({
      outcomes: [
        ...this.#state.outcomes,
        { ...outcome, id: ++this.#nextOutcomeId },
      ] as LibraryOutcome[],
    });
  }

  takeOutcomes = (): readonly LibraryOutcome[] => {
    const outcomes = this.#state.outcomes;
    if (outcomes.length > 0) this.#set({ outcomes: [] });
    return outcomes;
  };

  retrySave = (id: string): void => {
    this.#save(id);
  };

  #set(changes: Partial<LibrarySnapshot>): void {
    this.#state = { ...this.#state, ...changes };
    for (const listener of this.#listeners) listener();
  }

  #setSheets(
    sheets: readonly Sheet[],
    preferredId: string | null | undefined = this.#state.selected?.id,
    changes: Partial<Omit<LibrarySnapshot, "sheets" | "selected">> = {},
  ): void {
    const selected = sheets.find((sheet) => sheet.id === preferredId) ?? sheets[0] ?? null;
    if (
      selected !== null &&
      (selected.id !== this.#state.selected?.id || changes.opens !== undefined)
    ) {
      writeStorageValue(LAST_OPEN_SHEET_KEY, selected.id);
    }
    this.#set({ ...changes, sheets, selected });
  }

  #put(sheet: Sheet, options: { open?: boolean } = {}): void {
    const sheets = upsertSheet(this.#state.sheets, sheet);
    if (options.open) this.#setSheets(sheets, sheet.id, { opens: this.#state.opens + 1 });
    else this.#setSheets(sheets);
  }

  start(): void {
    if (this.#started) return;
    this.#started = true;
    document.addEventListener("visibilitychange", this.#flushWhenHidden);
    window.addEventListener("pagehide", this.#flushInBackground);
    Effect.runFork(
      boot.pipe(
        Effect.provide(IndexedDbSheetPersistence),
        Effect.match({
          onSuccess: (booted) => this.#ready(booted),
          onFailure: (error) => this.#bootFailed(error),
        }),
      ),
    );
  }

  #flushWhenHidden = (): void => {
    if (document.visibilityState === "hidden") this.#flushInBackground();
  };

  #ready({ store, loaded, initial, canSeed }: Booted): void {
    this.#persistence = store;
    if (canSeed || loaded.sheets.length > 0) {
      for (const sheet of initial) this.#storedVersions.set(sheet.id, sheet.updatedAt);
    }
    this.#setSheets(sortedSheets(initial), readStorageValue(LAST_OPEN_SHEET_KEY), {
      ready: true,
      hasUnreadableSchema: loaded.hasUnreadableSchema,
      opens: this.#state.opens + 1,
    });
    this.#reportMalformedRecords(loaded.hasMalformedRecords);
    Effect.runFork(this.#inspectDurability());

    if ("BroadcastChannel" in window) {
      this.#channel = new BroadcastChannel("calcout.library");
      this.#channel.onmessage = () => this.#refreshFromStorage();
    }
  }

  #bootFailed(error: LibraryBootError): void {
    const fallback = createSheet();
    this.#setSheets([fallback], fallback.id, {
      ready: true,
      storageStatus: "unavailable",
      opens: this.#state.opens + 1,
    });
    this.#report({ kind: "boot-failed", error });
  }

  #reportMalformedRecords(hasMalformedRecords: boolean): void {
    if (this.#hasMalformedRecords === hasMalformedRecords) return;
    this.#hasMalformedRecords = hasMalformedRecords;
    this.#report({ kind: "malformed-records", present: hasMalformedRecords });
  }

  #announceChange(): void {
    this.#storageRevision += 1;
    this.#channel?.postMessage({ type: "library-changed" });
  }

  requestPersistence = (): void => {
    const status = this.#state.storageStatus;
    if (status !== "evictable" && status !== "denied" && status !== "failed") return;
    this.#durabilityRevision++;
    this.#set({ storageStatus: "requesting" });
    Effect.runFork(
      Effect.tryPromise(() => navigator.storage.persist()).pipe(
        Effect.match({
          onFailure: () => this.#set({ storageStatus: "failed" }),
          onSuccess: (granted) => this.#set({ storageStatus: granted ? "persistent" : "denied" }),
        }),
      ),
    );
  };

  #inspectDurability(): Effect.Effect<void> {
    return Effect.gen({ self: this }, function* () {
      const storage = navigator.storage;
      if (this.#state.storageStatus !== "requesting") {
        const revision = ++this.#durabilityRevision;
        const result = yield* Effect.result(Effect.tryPromise(() => storage.persisted()));
        if (revision === this.#durabilityRevision) {
          const previous = this.#state.storageStatus;
          if (Result.isFailure(result)) this.#set({ storageStatus: "unavailable" });
          else if (result.success) this.#set({ storageStatus: "persistent" });
          else if (previous !== "denied" && previous !== "failed") {
            this.#set({ storageStatus: "evictable" });
          }
        }
      }

      const quota = yield* Effect.result(Effect.tryPromise(() => storage.estimate()));
      if (Result.isFailure(quota)) return;
      const estimate = quota.success;
      const nearlyFull =
        estimate.usage !== undefined &&
        estimate.quota !== undefined &&
        estimate.quota > 0 &&
        estimate.usage / estimate.quota >= STORAGE_WARNING_RATIO;
      if (nearlyFull && !this.#state.storageNearlyFull)
        this.#report({ kind: "storage-nearly-full" });
      this.#set({ storageNearlyFull: nearlyFull });
    });
  }

  #refreshFromStorage(): void {
    const store = this.#persistence;
    if (store === null) return;
    this.#refresh?.interruptUnsafe();
    this.#refresh = Effect.runFork(this.#refreshFrom(store));
  }

  #refreshFrom(store: SheetStorage): Effect.Effect<void> {
    return Effect.gen({ self: this }, function* () {
      let revision: number;
      let listed: Result.Result<StoredSheetList, unknown>;
      do {
        revision = this.#storageRevision;
        listed = yield* Effect.result(store.list());
      } while (Result.isSuccess(listed) && revision !== this.#storageRevision);
      if (Result.isFailure(listed)) {
        this.#report({ kind: "refresh-failed" });
        return;
      }
      const loaded = listed.success;
      const merged = loaded.sheets.filter((sheet) => !this.#deletedIds.has(sheet.id));
      for (const sheet of merged) {
        if (!this.#pending.has(sheet.id)) this.#storedVersions.set(sheet.id, sheet.updatedAt);
      }
      const sheets = new Map(merged.map((sheet) => [sheet.id, sheet]));
      for (const [id, sheet] of this.#pending) {
        if (!this.#deletedIds.has(id)) sheets.set(id, sheet);
      }
      this.#setSheets(sortedSheets([...sheets.values()]), undefined, {
        hasUnreadableSchema: loaded.hasUnreadableSchema,
      });
      this.#reportMalformedRecords(loaded.hasMalformedRecords);
    });
  }

  #markDirty(sheet: Sheet): void {
    this.#pending.set(sheet.id, sheet);
    this.#put(sheet);
    this.#cancelAutosave();
    this.#autosave = Effect.runFork(
      Effect.sleep(AUTOSAVE_DELAY_MS).pipe(
        Effect.andThen(
          Effect.sync(() => {
            this.#autosave = null;
            this.#flushInBackground();
          }),
        ),
      ),
    );
  }

  #cancelAutosave(): void {
    this.#autosave?.interruptUnsafe();
    this.#autosave = null;
  }

  #flushInBackground = (): void => {
    Effect.runFork(Effect.ignore(this.flush()));
  };

  flush(): Effect.Effect<void, LibraryWriteFailed> {
    return Effect.gen({ self: this }, function* () {
      this.#cancelAutosave();
      while (this.#pending.size > 0) {
        const saves = [...this.#pending.keys()].map((id) => this.#save(id));
        const results = yield* Effect.all(saves.map((save) => Effect.result(save)));
        const failed = results.find(Result.isFailure);
        if (failed !== undefined) return yield* Effect.fail(failed.failure);
      }
    });
  }

  #save(id: string): Effect.Effect<void, LibraryWriteFailed> {
    const store = this.#persistence;
    if (this.#deletedIds.has(id)) return Effect.void;
    if (store === null) {
      return Effect.fail(new LibraryWriteFailed({ cause: new LibraryUnavailable({}) }));
    }
    let write = this.#writes.get(id);
    if (write === undefined) {
      const started = Effect.runFork(this.#commitPending(store, id));
      write = started;
      this.#writes.set(id, started);
      started.addObserver(() => {
        if (this.#writes.get(id) === started) this.#writes.delete(id);
      });
    }
    return Fiber.join(write);
  }

  #commitPending(store: SheetStorage, id: string): Effect.Effect<void, LibraryWriteFailed> {
    return Effect.gen({ self: this }, function* () {
      let sheet = this.#pending.get(id);
      while (sheet !== undefined && !this.#deletedIds.has(id)) {
        const written = yield* Effect.result(store.put(sheet, this.#storedVersions.get(id)));
        if (this.#deletedIds.has(id)) return;
        if (Result.isFailure(written)) {
          const error = written.failure;
          if (error._tag === "LibraryConflict") {
            return yield* this.#saveConflictCopy(store, id, error.current);
          }
          return yield* this.#saveFailed(id, error);
        }
        this.#storedVersions.set(id, sheet.updatedAt);
        Effect.runFork(this.#inspectDurability());
        if (this.#pending.get(id) === sheet) this.#pending.delete(id);
        this.#report({ kind: "save-succeeded", sheetId: id });
        this.#announceChange();
        sheet = this.#pending.get(id);
      }
    });
  }

  #saveFailed(id: string, error: LibraryWriteFailed): Effect.Effect<void, LibraryWriteFailed> {
    return Effect.suspend(() => {
      if (this.#deletedIds.has(id)) return Effect.void;
      const latest = this.#pending.get(id);
      if (latest !== undefined) this.#report({ kind: "save-failed", sheet: latest });
      return Effect.fail(error);
    });
  }

  #saveConflictCopy(
    store: SheetStorage,
    originalId: string,
    current: Sheet | undefined,
  ): Effect.Effect<void, LibraryWriteFailed> {
    return Effect.gen({ self: this }, function* () {
      const local = this.#pending.get(originalId);
      if (local === undefined) return;
      const copy = withTitle(duplicateSheet(local), `${derivedTitle(local)} (conflict copy)`);
      const added = yield* Effect.result(addSheet(store, copy));
      if (Result.isFailure(added)) return yield* this.#saveFailed(originalId, added.failure);
      const latest = this.#pending.get(originalId);
      if (latest === undefined) {
        const removed = yield* Effect.result(store.delete(copy.id));
        if (Result.isFailure(removed)) return yield* this.#saveFailed(originalId, removed.failure);
        return;
      }

      this.#pending.delete(originalId);
      if (current === undefined) this.#storedVersions.delete(originalId);
      else this.#storedVersions.set(originalId, current.updatedAt);
      this.#storedVersions.set(copy.id, copy.updatedAt);
      const copyWithLatest =
        latest === local
          ? copy
          : withTitle(
              { ...latest, id: copy.id, createdAt: copy.createdAt, updatedAt: copy.updatedAt },
              `${derivedTitle(latest)} (conflict copy)`,
            );
      if (copyWithLatest !== copy) this.#pending.set(copy.id, copyWithLatest);

      const openCopy = this.#state.selected?.id === originalId;
      const sheets = this.#state.sheets.filter((sheet) => sheet.id !== originalId);
      if (current !== undefined) sheets.push(current);
      sheets.push(copyWithLatest);
      this.#setSheets(
        sortedSheets(sheets),
        openCopy ? copy.id : undefined,
        openCopy ? { opens: this.#state.opens + 1 } : {},
      );
      this.#report({ kind: "save-succeeded", sheetId: originalId });
      this.#announceChange();
      const saveLatest = copyWithLatest === copy ? Effect.void : this.#save(copy.id);
      yield* saveLatest.pipe(Effect.ensuring(Effect.sync(() => this.#refreshFromStorage())));
      this.#report({ kind: "conflict-copy-saved" });
    });
  }

  #editSelected(edit: (sheet: Sheet) => Sheet): void {
    const sheet = this.#state.selected;
    if (sheet === null) return;
    this.#markDirty(edit(sheet));
  }

  renameSheet = (title: string): void => {
    this.#editSelected((sheet) => withTitle(sheet, title === "" ? null : title));
  };

  setMoneyMode = (moneyMode: boolean): void => {
    this.#editSelected((sheet) => withDisplaySettings(sheet, { ...sheet.display, moneyMode }));
  };

  setLineNumbers = (lineNumbers: boolean): void => {
    this.#editSelected((sheet) => withDisplaySettings(sheet, { ...sheet.display, lineNumbers }));
  };

  setFontSize = (size: number): void => {
    const fontSize = clampSheetFontSize(size);
    this.#editSelected((sheet) => withDisplaySettings(sheet, { ...sheet.display, fontSize }));
  };

  replaceLines = (lines: Line[]): void => {
    this.#editSelected((sheet) => withLineIdentities(sheet, lines));
  };

  open = (id: string): boolean => {
    this.#flushInBackground();
    const sheet = this.#state.sheets.find((item) => item.id === id);
    if (sheet === undefined) return false;
    this.#setSheets(this.#state.sheets, sheet.id, { opens: this.#state.opens + 1 });
    return true;
  };

  createNew = (): void => {
    this.#add(createSheet());
  };

  loadDemo = (): void => {
    this.#add(createSheet(DEMO_SHEET_SOURCE));
  };

  #add(sheet: Sheet): void {
    this.#flushInBackground();
    this.#pending.set(sheet.id, sheet);
    this.#put(sheet, { open: true });
    this.#save(sheet.id);
  }

  #find(id: string): Sheet | null {
    return this.#state.sheets.find((sheet) => sheet.id === id) ?? null;
  }

  duplicate = (id: string): void => {
    const source = this.#find(id);
    if (source === null) return;
    this.#flushInBackground();
    const copy = duplicateSheet(source);
    this.#pending.set(copy.id, copy);
    this.#put(copy, { open: true });
    this.#save(copy.id);
  };

  clean = (): Effect.Effect<void, LibraryWriteFailed> =>
    Effect.gen({ self: this }, function* () {
      const expected = this.#state.sheets;
      const replacement = createSheet();
      const store = this.#persistence;
      if (store === null) {
        return yield* Effect.fail(new LibraryWriteFailed({ cause: new LibraryUnavailable({}) }));
      }
      yield* this.flush();
      yield* store.clean(expected, replacement);
      this.#storedVersions.clear();
      this.#storedVersions.set(replacement.id, replacement.updatedAt);
      this.#announceChange();
      this.#setSheets([replacement], replacement.id, { opens: this.#state.opens + 1 });
    });

  delete = (id: string): void => {
    if (this.#find(id) === null) return;
    const wasSelected = this.#state.selected?.id === id;
    this.#pending.delete(id);

    const remaining = this.#state.sheets.filter((sheet) => sheet.id !== id);
    const replacement = remaining.length === 0 ? createSheet() : null;
    if (replacement !== null) this.#pending.set(replacement.id, replacement);

    const store = this.#persistence;
    if (store !== null) this.#deletedIds.add(id);
    this.#setSheets(
      replacement === null ? remaining : [replacement],
      undefined,
      wasSelected ? { opens: this.#state.opens + 1 } : {},
    );
    if (store !== null) {
      Effect.runFork(
        this.#deleteStored(store, id).pipe(
          Effect.andThen(
            Effect.sync(() => {
              if (replacement !== null) this.#save(replacement.id);
            }),
          ),
        ),
      );
    }
  };

  #deleteStored(store: SheetStorage, id: string): Effect.Effect<void> {
    return Effect.gen({ self: this }, function* () {
      const writing = this.#writes.get(id);
      if (writing !== undefined) yield* Effect.exit(Fiber.join(writing));
      yield* store.delete(id);
      this.#announceChange();
    }).pipe(
      Effect.catchTag("LibraryWriteFailed", () =>
        Effect.sync(() => this.#report({ kind: "delete-failed" })),
      ),
      Effect.ensuring(
        Effect.sync(() => {
          this.#deletedIds.delete(id);
          this.#storedVersions.delete(id);
        }),
      ),
    );
  }

  importSheets = (imported: Sheet[]): Effect.Effect<{ persisted: boolean }, LibraryWriteFailed> =>
    Effect.gen({ self: this }, function* () {
      const store = this.#persistence;
      if (store !== null) yield* store.putAll(imported);
      for (const sheet of imported) {
        this.#storedVersions.set(sheet.id, sheet.updatedAt);
        this.#pending.delete(sheet.id);
      }
      this.#setSheets(sortedSheets([...this.#state.sheets, ...imported]));
      if (store !== null) this.#announceChange();
      return { persisted: store !== null };
    });
}

const boot: Effect.Effect<Booted, LibraryBootError, SheetPersistence> = Effect.gen(function* () {
  const store = yield* SheetPersistence;
  const loaded = yield* store.list();
  const initial = ensureNonEmptyLibrary(loaded.sheets);
  const canSeed = !loaded.hasUnreadableSchema && !loaded.hasMalformedRecords;
  if (loaded.sheets.length === 0 && canSeed) {
    yield* store
      .put(initial[0]!)
      .pipe(Effect.mapError((cause) => new LibrarySeedFailed({ cause })));
  }
  return { store, loaded, initial, canSeed };
});

export const libraryStore = new LibraryStore();

export type { LibraryStore };
