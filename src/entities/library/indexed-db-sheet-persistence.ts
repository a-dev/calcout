import { Effect, Layer } from "effect";
import { openDB, type IDBPDatabase } from "idb";

import { readStoredSheet, type Sheet } from "../sheet";
import {
  LibraryConflict,
  LibraryOpenFailed,
  LibraryReadFailed,
  LibraryUnavailable,
  LibraryVersionTooNew,
  LibraryWriteFailed,
  type LibraryOpenError,
} from "./library-errors";
import { SheetPersistence, type StoredSheetList } from "./persistence";

const DATABASE_NAME = "calcout";
const STORE_NAME = "sheets";
const DATABASE_VERSION = 1;

function openError(cause: unknown): LibraryOpenError {
  const name = cause instanceof DOMException ? cause.name : undefined;
  if (name === "VersionError") return new LibraryVersionTooNew({ cause });
  if (name === "SecurityError") return new LibraryUnavailable({ cause });
  return new LibraryOpenFailed({ cause });
}

const openDatabase = Effect.suspend(() =>
  typeof indexedDB === "undefined"
    ? Effect.fail(new LibraryUnavailable({}))
    : Effect.tryPromise({
        try: () =>
          openDB(DATABASE_NAME, DATABASE_VERSION, {
            upgrade(db) {
              if (!db.objectStoreNames.contains(STORE_NAME))
                db.createObjectStore(STORE_NAME, { keyPath: "id" });
            },
          }),
        catch: openError,
      }),
);

function readRecords(records: unknown[]): StoredSheetList {
  const sheets: Sheet[] = [];
  let hasUnreadableSchema = false;
  let hasMalformedRecords = false;
  for (const record of records) {
    const result = readStoredSheet(record);
    switch (result.kind) {
      case "readable":
        sheets.push(result.sheet);
        break;
      case "newer-schema":
        hasUnreadableSchema = true;
        break;
      case "malformed":
        hasMalformedRecords = true;
        break;
    }
  }
  return { sheets, hasUnreadableSchema, hasMalformedRecords };
}

/** IndexedDB commits a transaction when an await does not wait for an IDB request. Do not await non-IDB work in this function. */
async function compareAndWrite(
  database: IDBPDatabase,
  sheet: Sheet,
  expected: string,
): Promise<{ kind: "saved" } | { kind: "conflict"; current: Sheet | undefined }> {
  const transaction = database.transaction(STORE_NAME, "readwrite");
  const record: unknown = await transaction.store.get(sheet.id);
  const result = readStoredSheet(record);
  const current = result.kind === "readable" ? result.sheet : undefined;
  if (current?.updatedAt !== expected) {
    await transaction.done;
    return { kind: "conflict", current };
  }
  await Promise.all([transaction.store.put(sheet), transaction.done]);
  return { kind: "saved" };
}

function persistenceOver(database: IDBPDatabase): SheetPersistence["Service"] {
  const write = (run: () => Promise<unknown>) =>
    Effect.tryPromise({ try: run, catch: (cause) => new LibraryWriteFailed({ cause }) }).pipe(
      Effect.asVoid,
    );
  return {
    list: () =>
      Effect.tryPromise({
        try: () => database.getAll(STORE_NAME),
        catch: (cause) => new LibraryReadFailed({ cause }),
      }).pipe(Effect.map(readRecords)),
    put: (sheet, expectedUpdatedAt) =>
      expectedUpdatedAt === undefined
        ? write(() => database.add(STORE_NAME, sheet))
        : Effect.tryPromise({
            try: () => compareAndWrite(database, sheet, expectedUpdatedAt),
            catch: (cause) => new LibraryWriteFailed({ cause }),
          }).pipe(
            Effect.flatMap((outcome) =>
              outcome.kind === "conflict"
                ? Effect.fail(new LibraryConflict({ current: outcome.current }))
                : Effect.void,
            ),
          ),
    putAll: (sheets) =>
      write(async () => {
        const transaction = database.transaction(STORE_NAME, "readwrite");
        await Promise.all([
          ...sheets.map((sheet) => transaction.store.put(sheet)),
          transaction.done,
        ]);
      }),
    clean: (expected, replacement) =>
      write(async () => {
        const transaction = database.transaction(STORE_NAME, "readwrite");
        const records = await transaction.store.getAll();
        const versions = new Map(expected.map((sheet) => [sheet.id, sheet.updatedAt]));
        if (
          records.length !== versions.size ||
          records.some((record) => {
            const result = readStoredSheet(record);
            return (
              result.kind !== "readable" || versions.get(result.sheet.id) !== result.sheet.updatedAt
            );
          })
        ) {
          await transaction.done;
          throw new Error("Library changed or contains unreadable Sheets");
        }
        await Promise.all([
          transaction.store.clear(),
          transaction.store.add(replacement),
          transaction.done,
        ]);
      }),
    delete: (id) => write(() => database.delete(STORE_NAME, id)),
  };
}

export const IndexedDbSheetPersistence: Layer.Layer<SheetPersistence, LibraryOpenError> =
  Layer.effect(SheetPersistence, Effect.map(openDatabase, persistenceOver));
