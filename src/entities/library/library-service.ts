import { Context, Effect, Layer } from "effect";

import type { Sheet } from "../sheet";
import type { LibraryWriteFailed } from "./library-errors";
import { libraryStore } from "./library-store";

export class Library extends Context.Service<
  Library,
  {
    readonly importSheets: (
      sheets: Sheet[],
    ) => Effect.Effect<{ persisted: boolean }, LibraryWriteFailed>;
    readonly flush: Effect.Effect<void, LibraryWriteFailed>;
  }
>()("calcout/Library") {}

export const LibraryLive = Layer.succeed(Library, {
  importSheets: (sheets) => libraryStore.importSheets(sheets),
  flush: Effect.suspend(() => libraryStore.flush()),
});

declare module "@/shared/lib/effect/app-services" {
  interface AppServiceRegistry {
    Library: Library;
  }
}
