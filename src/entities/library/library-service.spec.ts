import { Effect, Exit } from "effect";
import { afterEach, expect, it, vi } from "vitest";

import { createSheet } from "../sheet";
import { LibraryWriteFailed } from "./library-errors";
import { Library, LibraryLive } from "./library-service";
import { libraryStore } from "./library-store";

const run = <A, E>(use: (library: Library["Service"]) => Effect.Effect<A, E>) =>
  Effect.runPromiseExit(Effect.flatMap(Library, use).pipe(Effect.provide(LibraryLive)));

afterEach(() => vi.restoreAllMocks());

it("passes the store's outcome through", async () => {
  vi.spyOn(libraryStore, "importSheets").mockReturnValue(Effect.succeed({ persisted: false }));
  expect(await run((library) => library.importSheets([createSheet()]))).toEqual(
    Exit.succeed({ persisted: false }),
  );
});

it("passes a failed write through as LibraryWriteFailed with the cause", async () => {
  const cause = new Error("Storage is unavailable.");
  vi.spyOn(libraryStore, "importSheets").mockReturnValue(
    Effect.fail(new LibraryWriteFailed({ cause })),
  );
  expect(await run((library) => library.importSheets([createSheet()]))).toEqual(
    Exit.fail(new LibraryWriteFailed({ cause })),
  );
});

it("flushes through the store each time it runs", async () => {
  const flush = vi
    .spyOn(libraryStore, "flush")
    .mockReturnValueOnce(Effect.void)
    .mockReturnValueOnce(Effect.fail(new LibraryWriteFailed({ cause: "full" })));
  expect(await run((library) => library.flush)).toEqual(Exit.void);
  expect(await run((library) => library.flush)).toEqual(
    Exit.fail(new LibraryWriteFailed({ cause: "full" })),
  );
  expect(flush).toHaveBeenCalledTimes(2);
});
