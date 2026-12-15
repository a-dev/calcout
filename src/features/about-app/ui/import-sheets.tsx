import { useRef, useState, type ChangeEvent, type ReactElement } from "react";

import { DownloadSimpleIcon, UploadSimpleIcon } from "@phosphor-icons/react";
import { Effect } from "effect";

import { Library } from "../../../entities/library";
import { readExportFile, type ExportFileReadError, type Sheet } from "../../../entities/sheet";
import { useEffectTask, type TaskResult } from "../../../shared/lib/effect";
import { Button } from "../../../shared/ui";

import { cx, borders } from "#styles";
import styles from "./import-sheets.module.css";

type Message = { text: string; tone: "info" | "error" };

const FALLBACK = "This file could not be imported.";

function errorText(cause: unknown): string {
  return cause instanceof Error ? cause.message : FALLBACK;
}

function importToLibrary(sheets: Sheet[]) {
  return Effect.gen(function* () {
    const library = yield* Library;
    const { persisted } = yield* library.importSheets(sheets);
    return { persisted, count: sheets.length };
  });
}

function readMessage(result: TaskResult<Sheet[], ExportFileReadError>): Message | null {
  switch (result._tag) {
    case "Success":
      return null;
    case "Failure": {
      const { error } = result;
      const text = error._tag === "ExportFileUnreadable" ? errorText(error.cause) : error.message;
      return { text, tone: "error" };
    }
    case "Defect":
      return { text: FALLBACK, tone: "error" };
  }
}

function importMessage(
  result: TaskResult<{ persisted: boolean; count: number }, { cause: unknown }>,
): Message {
  switch (result._tag) {
    case "Success": {
      const { persisted, count } = result.value;
      const imported = `Imported ${count} ${count === 1 ? "Sheet" : "Sheets"}`;
      return persisted
        ? { text: `${imported}.`, tone: "info" }
        : { text: `${imported} in this tab. They cannot be saved in this browser.`, tone: "error" };
    }
    case "Failure":
      return { text: errorText(result.error.cause), tone: "error" };
    case "Defect":
      return { text: FALLBACK, tone: "error" };
  }
}

export function ImportSheets({
  onExportLibrary,
}: {
  onExportLibrary: (() => void) | undefined;
}): ReactElement {
  const read = useEffectTask(readExportFile);
  const save = useEffectTask(importToLibrary, {
    onExit: (result) => {
      if (result._tag === "Success") read.reset();
    },
  });
  const fileInput = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState("");

  const candidate = read.result?._tag === "Success" ? { sheets: read.result.value } : null;
  const message = save.result
    ? importMessage(save.result)
    : read.result
      ? readMessage(read.result)
      : null;
  const importing = save.running;

  const chooseFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    setFileName(file?.name ?? "");
    save.reset();
    read.reset();
    if (file !== undefined) read.run(file);
  };

  const confirmImport = () => {
    if (candidate !== null) save.run(candidate.sheets);
  };

  return (
    <section className={styles.root} aria-labelledby="about-backups">
      <h3 className={styles.heading} id="about-backups">
        Backups &amp; import
      </h3>
      <p className={styles.description}>
        Download a copy of your library or add sheets from a backup.
      </p>
      <div className={styles.actions}>
        <Button
          className={styles.action}
          variant="secondary"
          size="m"
          disabled={!onExportLibrary}
          onClick={onExportLibrary}
        >
          <DownloadSimpleIcon className={styles.icon} size={19} aria-hidden="true" /> Export Library
        </Button>
        <Button
          className={styles.action}
          variant="secondary"
          size="m"
          disabled={importing}
          onClick={() => {
            if (fileInput.current) {
              fileInput.current.value = "";
              fileInput.current.click();
            }
          }}
        >
          <UploadSimpleIcon className={styles.icon} size={19} aria-hidden="true" /> Import Backup
        </Button>
      </div>
      <input
        ref={fileInput}
        hidden
        aria-label="Choose an Export File"
        type="file"
        accept=".json,application/json"
        onChange={chooseFile}
        disabled={importing}
      />
      {candidate !== null ? (
        <>
          <p className={cx(styles.preview, borders.roundedS)}>
            <strong className={styles.fileName}>{fileName}</strong>
            This will add {candidate.sheets.length}{" "}
            {candidate.sheets.length === 1 ? "Sheet" : "Sheets"} to your Library. Nothing already
            here will be changed.
          </p>
          <Button variant="primary" size="m" onClick={confirmImport} disabled={importing}>
            Import {candidate.sheets.length} {candidate.sheets.length === 1 ? "Sheet" : "Sheets"}
          </Button>
        </>
      ) : null}
      <p className={styles.status} role="status" aria-atomic="true" data-tone={message?.tone}>
        {message?.text ?? ""}
      </p>
    </section>
  );
}
