import { Data, Effect } from "effect";

import { importExportFile, type Sheet } from "./sheet";

const MAX_EXPORT_FILE_BYTES = 50 * 1024 * 1024;

export class ExportFileTooLarge extends Data.TaggedError("ExportFileTooLarge") {
  override readonly message = "This file is larger than 50 MB and was not imported.";
}

export class ExportFileUnreadable extends Data.TaggedError("ExportFileUnreadable")<{
  readonly cause: unknown;
}> {}

export class ExportFileNotJson extends Data.TaggedError("ExportFileNotJson") {
  override readonly message = "This file is not valid JSON.";
}

export class ExportFileInvalid extends Data.TaggedError("ExportFileInvalid")<{
  readonly message: string;
}> {}

export type ExportFileReadError =
  | ExportFileTooLarge
  | ExportFileUnreadable
  | ExportFileNotJson
  | ExportFileInvalid;

export function readExportFile(file: Blob): Effect.Effect<Sheet[], ExportFileReadError> {
  if (file.size > MAX_EXPORT_FILE_BYTES) return Effect.fail(new ExportFileTooLarge());
  return Effect.tryPromise({
    try: () => file.text(),
    catch: (cause) => new ExportFileUnreadable({ cause }),
  }).pipe(
    Effect.flatMap((text) =>
      Effect.try({ try: (): unknown => JSON.parse(text), catch: () => new ExportFileNotJson() }),
    ),
    Effect.flatMap((value) =>
      Effect.try({
        try: () => importExportFile(value),
        catch: (cause) =>
          new ExportFileInvalid({
            message: cause instanceof Error ? cause.message : "This file could not be imported.",
          }),
      }),
    ),
  );
}
