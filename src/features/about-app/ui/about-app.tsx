import { useId, useState, type ReactElement } from "react";

import {
  ArrowSquareOutIcon,
  BookOpenIcon,
  CaretRightIcon,
  CodeIcon,
  CoinsIcon,
  DownloadSimpleIcon,
  FunctionIcon,
  InfoIcon,
  KeyboardIcon,
  LinkIcon,
  ScalesIcon,
  ShieldCheckIcon,
  SigmaIcon,
} from "@phosphor-icons/react";

import type { StorageStatus } from "../../../entities/library";
import { withBase } from "../../../shared/lib/routing";
import { Button, Dialog, Logo } from "../../../shared/ui";
import { useInstallation } from "../model/use-installation";
import { ImportSheets } from "./import-sheets";
import { ThemeToggle } from "./theme-toggle";

import { cx, borders, utils } from "#styles";
import styles from "./about-app.module.css";

type AboutAppProps = {
  onExportLibrary: (() => void) | undefined;
  storageStatus: StorageStatus;
  storageNearlyFull: boolean;
  onRequestPersistence: () => void;
};

const ICON_SIZE = 16;
const HELP_ICON_SIZE = 20;

const REQUESTABLE: readonly StorageStatus[] = ["evictable", "denied", "failed"];

const REPOSITORY = "https://github.com/a-dev/calcout";

const helpHref = withBase("help/");

const FEATURES = [
  { label: "Totals", href: `${helpHref}#aggregates`, Icon: SigmaIcon },
  { label: "Functions", href: `${helpHref}#functions`, Icon: FunctionIcon },
  { label: "Money Mode", href: `${helpHref}#money-mode`, Icon: CoinsIcon },
  { label: "Share by link", href: `${helpHref}#share-link`, Icon: LinkIcon },
  { label: "Keyboard shortcuts", href: `${helpHref}#shortcuts`, Icon: KeyboardIcon },
] as const;

export function AboutApp({
  onExportLibrary,
  storageStatus,
  storageNearlyFull,
  onRequestPersistence,
}: AboutAppProps): ReactElement {
  const [open, setOpen] = useState(false);
  const storageWarningId = useId();
  const installation = useInstallation(storageStatus === "evictable");
  const close = () => setOpen(false);
  const canRequest =
    REQUESTABLE.includes(storageStatus) && typeof navigator.storage?.persist === "function";
  const atRisk =
    storageNearlyFull || REQUESTABLE.includes(storageStatus) || storageStatus === "unavailable";

  const denied = storageStatus === "denied";
  const installButton =
    installation.state === "available" ? (
      <Button
        className={styles.installAction}
        variant="primary"
        size="m"
        onClick={installation.install}
      >
        <DownloadSimpleIcon size={ICON_SIZE} aria-hidden="true" />
        Install Calcout
      </Button>
    ) : null;

  return (
    <>
      <button
        className={cx(styles.trigger, borders.roundedM)}
        type="button"
        aria-describedby={atRisk ? storageWarningId : undefined}
        onClick={() => setOpen(true)}
      >
        <InfoIcon className={styles.triggerIcon} size={ICON_SIZE} aria-hidden="true" />
        <span className={styles.triggerLabel}>About</span>
        <span className={styles.triggerHint} aria-hidden="true">
          {atRisk ? <span className={styles.triggerDot} /> : null}
          <CaretRightIcon size={14} />
        </span>
      </button>
      {atRisk ? (
        <span id={storageWarningId} className={utils.visuallyHidden}>
          Storage attention needed
        </span>
      ) : null}
      <Dialog
        open={open}
        classNames={{ popup: styles.popup }}
        onOpenChange={(value) => {
          if (!value) close();
        }}
      >
        <div className={styles.layout}>
          <div className={styles.learn}>
            <div className={styles.identityBlock}>
              <Dialog.Title className={styles.title}>
                <span className={utils.visuallyHidden}>About Calcout</span>
                <Logo variant="wordmark" decorative className={styles.wordmark} />
              </Dialog.Title>
              <p className={styles.tagline}>
                A notepad calculator that makes it easy to share your work with a link.
              </p>
            </div>

            <a className={cx(styles.helpAction, borders.roundedM)} href={helpHref}>
              <BookOpenIcon size={HELP_ICON_SIZE} aria-hidden="true" />
              Open Help
            </a>

            <nav aria-label="Help topics">
              <ul className={styles.navList}>
                {FEATURES.map(({ label, href, Icon }) => (
                  <li key={href}>
                    <a className={cx(styles.navLink, borders.roundedS)} href={href}>
                      <Icon className={styles.navIcon} size={ICON_SIZE} aria-hidden="true" />
                      {label}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>

            <a
              className={cx(styles.navLink, styles.privacy, borders.roundedS)}
              href={withBase("privacy/")}
            >
              <ShieldCheckIcon size={ICON_SIZE} aria-hidden="true" />
              Privacy
            </a>

            <ul className={cx(styles.navList, styles.external)}>
              <li>
                <a className={cx(styles.navLink, borders.roundedS)} href={REPOSITORY}>
                  <CodeIcon className={styles.navIcon} size={ICON_SIZE} aria-hidden="true" />
                  Source on GitHub
                  <ArrowSquareOutIcon
                    className={styles.externalIcon}
                    size={ICON_SIZE}
                    aria-hidden="true"
                  />
                </a>
              </li>
              <li>
                <a
                  className={cx(styles.navLink, borders.roundedS)}
                  href={`${REPOSITORY}/blob/main/LICENSE`}
                >
                  <ScalesIcon className={styles.navIcon} size={ICON_SIZE} aria-hidden="true" />
                  MIT License
                  <ArrowSquareOutIcon
                    className={styles.externalIcon}
                    size={ICON_SIZE}
                    aria-hidden="true"
                  />
                </a>
              </li>
            </ul>

            <p className={styles.credit}>
              built by{" "}
              <a className={styles.author} href="https://github.com/a-dev">
                @a-dev
              </a>
            </p>
          </div>

          <div className={styles.settings}>
            <section className={styles.section} aria-labelledby="about-appearance">
              <h3 className={styles.heading} id="about-appearance">
                Appearance
              </h3>
              <ThemeToggle />
            </section>

            <section className={styles.section} aria-labelledby="about-offline-storage">
              <h3 className={styles.heading} id="about-offline-storage">
                Offline &amp; storage
              </h3>
              <p className={styles.installText}>
                Calcout works offline and saves your data in this browser.
              </p>
              {!denied && installation.state !== "unavailable" ? (
                <p className={styles.installText}>
                  Installing Calcout lets you open it like a regular app and may improve storage
                  reliability.
                  {installation.state === "ios"
                    ? " To install it, open the Share menu and choose Add to Home Screen."
                    : null}
                </p>
              ) : null}
              {denied ? null : installButton}
              <div
                className={cx(styles.storage, borders.roundedM)}
                data-storage={REQUESTABLE.includes(storageStatus) ? "evictable" : storageStatus}
              >
                <div role="status">
                  <p className={styles.storageStatus}>
                    <span className={styles.storageDot} aria-hidden="true" />
                    {storageLabel(storageStatus)}
                  </p>
                  <p className={styles.storageText}>
                    {storageDescription(
                      storageStatus,
                      canRequest,
                      installation.state !== "unavailable",
                    )}
                    {denied && installation.state === "ios"
                      ? " Open the Share menu and choose Add to Home Screen."
                      : null}
                  </p>
                </div>
                <div className={styles.storageActions}>
                  {denied ? installButton : null}
                  {canRequest ? (
                    <Button variant="secondary" size="m" onClick={onRequestPersistence}>
                      {storageStatus === "evictable" ? "Enable persistent storage" : "Try again"}
                    </Button>
                  ) : null}
                </div>
              </div>
              {storageNearlyFull ? (
                <div
                  className={cx(styles.storage, borders.roundedM)}
                  data-storage="nearly-full"
                  role="alert"
                >
                  <p className={styles.storageStatus}>
                    <span className={styles.storageDot} aria-hidden="true" />
                    Storage is nearly full
                  </p>
                  <p className={styles.storageText}>
                    Calcout may not be able to save new changes. Free up space on your device or
                    export your library.
                  </p>
                </div>
              ) : null}
            </section>

            <ImportSheets onExportLibrary={onExportLibrary} />

            <div className={styles.actions}>
              <Button variant="destructive" size="m" onClick={close}>
                Close
              </Button>
            </div>
          </div>
        </div>
      </Dialog>
    </>
  );
}

function storageLabel(status: StorageStatus): string {
  switch (status) {
    case "checking":
      return "Checking browser storage…";
    case "requesting":
      return "Requesting persistent storage…";
    case "persistent":
      return "Persistent storage is on";
    case "evictable":
      return "Persistent storage is off";
    case "denied":
      return "Persistent storage was declined";
    case "failed":
      return "Calcout could not request persistent storage";
    case "unavailable":
      return "Storage status unknown";
  }
}

function storageDescription(
  status: StorageStatus,
  canRequest: boolean,
  canInstall: boolean,
): string {
  switch (status) {
    case "checking":
    case "requesting":
      return "";
    case "persistent":
      return "Your browser won’t delete your data when space runs low. You can still remove it manually by clearing site data.";
    case "evictable":
      return canRequest
        ? "Your browser may delete your data when space runs low. Enable persistent storage to prevent this."
        : "Your browser may delete your data when space runs low.";
    case "denied":
      if (!canInstall)
        return "Some browsers are more likely to grant persistent storage after installation. If your browser offers an install option, install Calcout and try again.";
      return "Install Calcout, then try again. Some browsers are more likely to grant persistent storage after installation.";
    case "failed":
      return "Your browser may delete your data when space runs low.";
    case "unavailable":
      return "Calcout can’t check whether your browser will delete your data when space runs low.";
  }
}
