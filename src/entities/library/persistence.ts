import { Context, type Effect } from "effect";

import type { Sheet } from "../sheet";
import type { LibraryConflict, LibraryReadFailed, LibraryWriteFailed } from "./library-errors";

export type StoredSheetList = {
  sheets: Sheet[];
  hasUnreadableSchema: boolean;
  hasMalformedRecords: boolean;
};

export class SheetPersistence extends Context.Service<
  SheetPersistence,
  {
    readonly list: () => Effect.Effect<StoredSheetList, LibraryReadFailed>;
    readonly put: (
      sheet: Sheet,
      expectedUpdatedAt?: string,
    ) => Effect.Effect<void, LibraryWriteFailed | LibraryConflict>;
    readonly putAll: (sheets: Sheet[]) => Effect.Effect<void, LibraryWriteFailed>;
    readonly clean: (
      expected: readonly Sheet[],
      replacement: Sheet,
    ) => Effect.Effect<void, LibraryWriteFailed>;
    readonly delete: (id: string) => Effect.Effect<void, LibraryWriteFailed>;
  }
>()("calcout/SheetPersistence") {}
