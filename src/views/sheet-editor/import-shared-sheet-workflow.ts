import { Data, Effect } from "effect";

import { Library, type LibraryWriteFailed } from "@/entities/library";
import {
  decryptSecretShareLink,
  type DecryptSecretShareLinkError,
  type ShareLink,
  type Sheet,
} from "@/entities/sheet";

export class StaleAttempt extends Data.TaggedError("StaleAttempt") {}

export type ImportSharedSheetError =
  | DecryptSecretShareLinkError
  | LibraryWriteFailed
  | StaleAttempt;

type ImportableLink = Extract<ShareLink, { kind: "plain" | "secret" }>;

function readSheet(link: ImportableLink, password: string) {
  return link.kind === "plain"
    ? Effect.succeed(link.sheet)
    : decryptSecretShareLink({ bytes: link.bytes, password });
}

export function importSharedSheet({
  link,
  password,
  isCurrent,
}: {
  link: ImportableLink;
  password: string;
  isCurrent: () => boolean;
}): Effect.Effect<Sheet, ImportSharedSheetError, Library> {
  const attempt = Effect.gen(function* () {
    const sheet = yield* readSheet(link, password);
    if (!isCurrent()) return yield* new StaleAttempt();
    const library = yield* Library;
    yield* library.importSheets([sheet]);
    return sheet;
  });
  return attempt.pipe(
    Effect.exit,
    Effect.flatMap((exit) => (isCurrent() ? exit : Effect.fail(new StaleAttempt()))),
  );
}
