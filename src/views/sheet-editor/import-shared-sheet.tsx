import { useEffect, useId, useRef, useState, type SubmitEvent } from "react";

import { useEffectTask, type TaskResult } from "@/shared/lib/effect";
import { Button, Dialog, showToast } from "@/shared/ui";

import { libraryStore } from "@/entities/library";
import { derivedTitle, readShareLink, type ShareLink } from "@/entities/sheet";

import { importSharedSheet, type ImportSharedSheetError } from "./import-shared-sheet-workflow";
import { SharePasswordField } from "./share-password-field";

import styles from "./import-shared-sheet.module.css";

type PendingLink = {
  id: number;
  href: string;
  link: Exclude<ShareLink, { kind: "unrelated" }>;
};

const INVALID_LINK = "This Sheet link is invalid or unsupported. Ask for a new link.";
const CRYPTO_UNAVAILABLE = "Protected Sheet links cannot be opened in this browser.";

function attemptError(result: TaskResult<unknown, ImportSharedSheetError> | undefined): string {
  if (result === undefined || result._tag === "Success") return "";
  if (result._tag === "Defect") return INVALID_LINK;
  switch (result.error._tag) {
    case "ShareLinkAuthentication":
      return "That password didn’t unlock this Sheet. Check the password or ask for a new link.";
    case "ShareCryptoUnavailable":
      return CRYPTO_UNAVAILABLE;
    case "ShareLinkMalformed":
      return INVALID_LINK;
    case "LibraryWriteFailed":
      return "Couldn’t save this Sheet. Try importing again.";
    case "StaleAttempt":
      return "";
  }
}

export function ImportSharedSheet({ libraryReady }: { libraryReady: boolean }) {
  const [pending, setPending] = useState<PendingLink | null>(null);
  const current = useRef<PendingLink | null>(null);

  useEffect(() => {
    let nextId = 0;
    function readLocation() {
      const href = window.location.href;
      if (current.current?.href === href) return;
      const link = readShareLink(href);
      const next = link.kind === "unrelated" ? null : { id: nextId++, href, link };
      current.current = next;
      setPending(next);
    }
    window.addEventListener("hashchange", readLocation);
    readLocation();
    return () => {
      current.current = null;
      window.removeEventListener("hashchange", readLocation);
    };
  }, []);

  if (!pending || !libraryReady) return null;

  const isCurrent = () => current.current === pending && window.location.href === pending.href;

  function dismiss() {
    if (!isCurrent()) return;
    const { pathname, search } = window.location;
    window.history.replaceState(window.history.state, "", pathname + search);
    current.current = null;
    setPending(null);
  }

  return (
    <ImportDialog key={pending.id} link={pending.link} isCurrent={isCurrent} dismiss={dismiss} />
  );
}

function ImportDialog({
  link,
  isCurrent,
  dismiss,
}: {
  link: PendingLink["link"];
  isCurrent: () => boolean;
  dismiss: () => void;
}) {
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const passwordField = useRef<HTMLInputElement | HTMLTextAreaElement>(null);
  const attempt = useEffectTask(importSharedSheet, {
    onExit: (result) => {
      if (result._tag === "Defect") console.error(result.cause);
      if (result._tag !== "Success") {
        if (result._tag === "Failure" && result.error._tag === "ShareLinkAuthentication") {
          passwordField.current?.focus();
        }
        return;
      }
      dismiss();
      if (!libraryStore.open(result.value.id)) {
        showToast("This Sheet was imported and is available in the Library.", {
          placement: "inline",
          timeout: 0,
          priority: "high",
        });
      }
    },
  });
  const saving = attempt.running;
  const error = attemptError(attempt.result);
  const formId = useId();
  const guidanceId = useId();
  const errorId = useId();
  const protectedLink = link.kind === "secret";
  const linkError =
    link.kind === "invalid" || link.kind === "oversized"
      ? INVALID_LINK
      : protectedLink && !globalThis.crypto?.subtle
        ? CRYPTO_UNAVAILABLE
        : "";
  const canImport = !linkError && (!protectedLink || password.length > 0);

  function importSheet(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canImport || attempt.isRunning() || !isCurrent()) return;
    if (link.kind !== "plain" && link.kind !== "secret") return;
    attempt.reset();
    attempt.run({ link, password, isCurrent });
  }

  return (
    <Dialog
      open
      title={
        link.kind === "plain" ? (
          <span className={styles.title}>Import Sheet ‘{derivedTitle(link.sheet)}’</span>
        ) : (
          "Import Sheet"
        )
      }
      classNames={{ popup: styles.popup }}
      description={
        linkError
          ? undefined
          : protectedLink
            ? "Enter the password the sender shared with you to unlock this Sheet."
            : "Import adds a copy to this browser’s Library. Export the Sheet to keep a backup or move it to another browser."
      }
      initialFocus={protectedLink && !linkError ? passwordField : undefined}
      onClose={dismiss}
      footer={
        <>
          <Dialog.Close
            render={<Button variant="destructive" className={styles.close} type="button" />}
          >
            Close
          </Dialog.Close>
          {!linkError && (
            <Button type="submit" form={formId} disabled={!canImport || saving}>
              Import
            </Button>
          )}
        </>
      }
    >
      <form id={formId} className={styles.form} onSubmit={importSheet}>
        {protectedLink && !linkError && (
          <>
            <SharePasswordField
              ref={passwordField}
              password={password}
              visible={visible}
              busy={saving}
              guidanceId={`${guidanceId} ${errorId}`}
              autoComplete="off"
              onToggle={() => setVisible((current) => !current)}
              onChange={(value) => {
                setPassword(value);
                attempt.reset();
              }}
            />
            <p className={styles.hint} id={guidanceId}>
              The imported copy stays in this browser profile on this device. You won’t need the
              password to reopen it here. Export the Sheet to keep a backup or move it to another
              browser.
            </p>
          </>
        )}
        <div id={errorId} className={styles.error} role="alert">
          {linkError || error}
        </div>
      </form>
    </Dialog>
  );
}
