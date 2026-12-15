import { Data } from "effect";

import type { Sheet } from "../sheet";

export class LibraryUnavailable extends Data.TaggedError("LibraryUnavailable")<{
  readonly cause?: unknown;
}> {}

export class LibraryOpenFailed extends Data.TaggedError("LibraryOpenFailed")<{
  readonly cause: unknown;
}> {}

export class LibraryVersionTooNew extends Data.TaggedError("LibraryVersionTooNew")<{
  readonly cause: unknown;
}> {}

export class LibraryReadFailed extends Data.TaggedError("LibraryReadFailed")<{
  readonly cause: unknown;
}> {}

export class LibraryWriteFailed extends Data.TaggedError("LibraryWriteFailed")<{
  readonly cause: unknown;
}> {}

export class LibraryConflict extends Data.TaggedError("LibraryConflict")<{
  readonly current: Sheet | undefined;
}> {}

export class LibrarySeedFailed extends Data.TaggedError("LibrarySeedFailed")<{
  readonly cause: LibraryWriteFailed | LibraryConflict;
}> {}

export type LibraryOpenError = LibraryUnavailable | LibraryOpenFailed | LibraryVersionTooNew;

export type LibraryBootError = LibraryOpenError | LibraryReadFailed | LibrarySeedFailed;
