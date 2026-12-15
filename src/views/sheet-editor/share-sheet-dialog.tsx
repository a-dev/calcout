import { useId, useState, type RefObject } from "react";

import { CopySimpleIcon, DiceFiveIcon, LinkIcon, LockKeyIcon } from "@phosphor-icons/react";

import { useEffectTask, type TaskResult } from "@/shared/lib/effect";
import { Button, Dialog } from "@/shared/ui";

import { libraryStore } from "@/entities/library";
import { isSharePasswordValid, type Sheet } from "@/entities/sheet";

import { awaitCopy, startCopy, type CopyOutcome, type CopyShareLinkError } from "./copy-share-link";
import { startClipboardWrite } from "./lib/clipboard";
import { generatePassphrase } from "./lib/passphrase";
import { SharePasswordField } from "./share-password-field";

import { cx, borders, utils } from "#styles";
import styles from "./share-sheet-dialog.module.css";

type Props = {
  sheetId: Sheet["id"] | null;
  triggerRef: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
};

function copyError(
  result: TaskResult<CopyOutcome, CopyShareLinkError> | undefined,
  secure: boolean,
): string {
  if (result === undefined || result._tag === "Success") return "";
  if (result._tag === "Defect") return "Couldn’t copy the link. Try again.";
  switch (result.error._tag) {
    case "SheetNotInLibrary":
      return "This Sheet is no longer in the Library.";
    case "ShareLinkTooLong":
      return secure
        ? "This Sheet is too large to share by link."
        : "This Sheet is too large to share by link. Use “Download” to save an Export File.";
    case "ShareCryptoUnavailable":
      return "Protected sharing is unavailable in this browser. Choose plain sharing to continue.";
    case "ClipboardWriteFailed":
      return "Couldn’t copy the link. Try again.";
  }
}

export function ShareSheetDialog({ sheetId, triggerRef, onClose }: Props) {
  const [secure, setSecure] = useState(false);
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const copy = useEffectTask(awaitCopy);
  const generate = useEffectTask(generatePassphrase, {
    onExit(result) {
      if (result._tag === "Success") {
        setPassword(result.value);
        setVisible(true);
      }
    },
  });
  const clipboard = useEffectTask((write: ReturnType<typeof startClipboardWrite>) => write);
  const modeName = useId();
  const guidanceId = useId();
  const outcome = copy.result?._tag === "Success" ? copy.result.value : null;

  function clearFeedback() {
    copy.reset();
    generate.reset();
    clipboard.reset();
  }

  function changeMode(nextSecure: boolean) {
    clearFeedback();
    setSecure(nextSecure);
    setPassword("");
    setVisible(false);
  }

  function copyLink() {
    if (
      generate.isRunning() ||
      clipboard.isRunning() ||
      copy.isRunning() ||
      (secure && !isSharePasswordValid(password))
    )
      return;
    const started = startCopy({
      sheet: libraryStore.snapshot().sheets.find(({ id }) => id === sheetId),
      secure,
      password,
      origin: window.location.origin,
      ready: outcome?.kind === "ready" ? outcome : null,
    });
    clearFeedback();
    copy.run(started);
  }

  const copying = copy.running || clipboard.running;
  const busy = copying || generate.running;
  return (
    <Dialog
      title="Share sheet"
      description="Share a copy without including future edits."
      classNames={{ popup: styles.popup }}
      open={sheetId !== null}
      finalFocus={triggerRef}
      onClose={() => {
        changeMode(false);
        onClose();
      }}
      footer={
        <>
          <Dialog.Close render={<Button variant="destructive" className={styles.close} />}>
            Close
          </Dialog.Close>
          <span role="status" className={styles.status}>
            {outcome?.kind === "copied" && "Link copied"}
          </span>
          <Button disabled={busy || (secure && !isSharePasswordValid(password))} onClick={copyLink}>
            Copy link
          </Button>
        </>
      }
    >
      <fieldset className={styles.modes} disabled={copying}>
        <legend className={utils.visuallyHidden}>Sharing mode</legend>
        <label className={cx(styles.choice, borders.roundedM)}>
          <input
            className={styles.radio}
            type="radio"
            name={modeName}
            checked={!secure}
            onChange={() => changeMode(false)}
          />
          <LinkIcon className={styles.choiceIcon} size={22} aria-hidden="true" />
          <span>
            <strong>Share sheet</strong>
            <span className={styles.hint}>Anyone with the link can read this Sheet.</span>
          </span>
        </label>
        <label className={cx(styles.choice, borders.roundedM)}>
          <input
            className={styles.radio}
            type="radio"
            name={modeName}
            checked={secure}
            onChange={() => changeMode(true)}
          />
          <LockKeyIcon className={styles.choiceIcon} size={22} aria-hidden="true" />
          <span>
            <strong>Share sheet securely</strong>
            <span className={styles.hint}>A password protects the encrypted copy.</span>
          </span>
        </label>
      </fieldset>
      {secure && (
        <div className={styles.password}>
          <SharePasswordField
            password={password}
            visible={visible}
            busy={busy}
            guidanceId={guidanceId}
            autoComplete="new-password"
            onToggle={() => setVisible((current) => !current)}
            onChange={(value) => {
              setPassword(value);
              clearFeedback();
            }}
          />
          <div className={styles.passwordActions}>
            <Button
              size="s"
              variant="outline"
              disabled={busy}
              onClick={() => {
                clearFeedback();
                generate.run();
              }}
            >
              <DiceFiveIcon size={16} aria-hidden="true" />
              {generate.running ? "Generating…" : "Generate"}
            </Button>
            <Button
              size="s"
              variant="outline"
              disabled={busy || !password}
              onClick={() => {
                clearFeedback();
                clipboard.run(startClipboardWrite(password));
              }}
            >
              <CopySimpleIcon size={16} aria-hidden="true" /> Copy password
            </Button>
            <span className={styles.passwordFeedback} aria-live="polite" aria-atomic="true">
              {generate.result?._tag === "Success" && "Password generated"}
              {clipboard.result?._tag === "Success" && "Password copied"}
            </span>
          </div>
          <p id={guidanceId} className={styles.hint}>
            Use at least 15 characters or generate seven random words. Send the password separately.
            Calcout can’t recover it.
          </p>
        </div>
      )}
      <div aria-live="polite" className={styles.ready}>
        {outcome?.kind === "ready" && "Link ready. Select Copy link again to copy it."}
      </div>
      <div role="alert" className={styles.error}>
        {generate.result &&
          generate.result._tag !== "Success" &&
          "Couldn’t generate a password. Check your connection or enter your own password."}
        {clipboard.result &&
          clipboard.result._tag !== "Success" &&
          "Couldn’t copy the password. Select Show password and copy it manually."}
        {copyError(copy.result, secure)}
      </div>
    </Dialog>
  );
}
