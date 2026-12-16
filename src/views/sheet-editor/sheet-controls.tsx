import { useId, useRef, useState, type ReactElement } from "react";

import {
  ArrowLeftIcon,
  DotsThreeCircleIcon,
  DownloadSimpleIcon,
  ListBulletsIcon,
  ShareNetworkIcon,
  TrashIcon,
} from "@phosphor-icons/react";

import { Button, LiveRegion, Menu } from "@/shared/ui";
import { DeleteConfirmation } from "@/shared/ui/delete-confirmation";

import { displayTitle, libraryStore } from "@/entities/library";
import { derivedTitle, SHEET_FONT_SIZE, sheetFontSize, type Sheet } from "@/entities/sheet";

import { CodeMirrorEditor } from "./code-mirror-editor";
import { copySheetToClipboard } from "./lib/copy-sheet";
import type { ActiveResult } from "./lib/evaluation-extension";
import { ShareSheetDialog } from "./share-sheet-dialog";

import { borders, cx } from "#styles";
import styles from "./sheet-controls.module.css";

const NO_RESULT: ActiveResult = { display: null, fullPrecision: null };
const ICON_SIZE = 16;

type SheetControlsProps = {
  sheet: Sheet;
  onLeave: () => void;
  onFocusLibraryFilter: () => void;
  onExportSheet: () => void;
};

export function SheetControls({
  sheet,
  onLeave,
  onFocusLibraryFilter,
  onExportSheet,
}: SheetControlsProps): ReactElement {
  const [activeResult, setActiveResult] = useState<ActiveResult>(NO_RESULT);
  const [deleting, setDeleting] = useState(false);
  const [sharing, setSharing] = useState(false);
  const shareTrigger = useRef<HTMLButtonElement>(null);
  const moneyModeId = useId();
  const lineNumbersId = useId();

  const copySheet = () => copySheetToClipboard(sheet.lines, sheet.display);
  const setMoneyMode = (on: boolean) => libraryStore.setMoneyMode(on);
  const setLineNumbers = (on: boolean) => libraryStore.setLineNumbers(on);
  const lineNumbers = sheet.display.lineNumbers === true;
  const fontSize = sheetFontSize(sheet.display);

  return (
    <div className={styles.root}>
      <LiveRegion>
        {activeResult.display === null ? "" : `Result: ${activeResult.display}`}
      </LiveRegion>
      <header className={styles.header}>
        <Button
          variant="ghost"
          size="icon-s"
          className={styles.back}
          aria-label="Back to Library"
          title="Back to Library"
          onClick={onLeave}
        >
          <ArrowLeftIcon size={ICON_SIZE} aria-hidden="true" />
        </Button>
        <h1 className={styles.title}>{displayTitle(sheet)}</h1>
        <div className={styles.actions}>
          <label className={styles.moneyMode} htmlFor={moneyModeId}>
            <input
              id={moneyModeId}
              className={styles.checkbox}
              type="checkbox"
              checked={sheet.display.moneyMode}
              onChange={(event) => setMoneyMode(event.target.checked)}
            />
            Money Mode
          </label>
          <label className={styles.moneyMode} htmlFor={lineNumbersId}>
            <input
              id={lineNumbersId}
              className={styles.checkbox}
              type="checkbox"
              checked={lineNumbers}
              onChange={(event) => setLineNumbers(event.target.checked)}
            />
            Line numbers
          </label>
        </div>
        <div
          className={cx(styles.fontSize, borders.roundedS)}
          role="group"
          aria-label={`Font size, ${fontSize} px`}
        >
          <button
            type="button"
            className={styles.fontSizeButton}
            aria-label="Decrease font size"
            title="Decrease font size"
            disabled={fontSize <= SHEET_FONT_SIZE.min}
            onClick={() => libraryStore.setFontSize(fontSize - 1)}
          >
            <span className={styles.fontSizeSmall} aria-hidden="true">
              A
            </span>
          </button>
          <span className={styles.fontSizeDivider} aria-hidden="true" />
          <button
            type="button"
            className={styles.fontSizeButton}
            aria-label="Increase font size"
            title="Increase font size"
            disabled={fontSize >= SHEET_FONT_SIZE.max}
            onClick={() => libraryStore.setFontSize(fontSize + 1)}
          >
            <span className={styles.fontSizeLarge} aria-hidden="true">
              A
            </span>
          </button>
        </div>
        <Button ref={shareTrigger} size="s" onClick={() => setSharing(true)} aria-haspopup="dialog">
          <ShareNetworkIcon size={ICON_SIZE} aria-hidden="true" /> Share
        </Button>
        <Button
          variant="ghost"
          size="icon-s"
          aria-label="Delete sheet"
          title="Delete sheet"
          aria-haspopup="dialog"
          onClick={() => setDeleting(true)}
        >
          <TrashIcon size={18} aria-hidden="true" />
        </Button>
        <Menu
          label="Sheet actions"
          trigger={
            <Button variant="ghost" size="icon-s">
              <DotsThreeCircleIcon size={20} aria-hidden="true" />
            </Button>
          }
        >
          <Menu.CheckboxItem
            className={styles.narrowOnly}
            checked={sheet.display.moneyMode}
            onCheckedChange={setMoneyMode}
          >
            Money Mode
          </Menu.CheckboxItem>
          <Menu.CheckboxItem
            className={styles.narrowOnly}
            checked={lineNumbers}
            onCheckedChange={setLineNumbers}
          >
            Line numbers
          </Menu.CheckboxItem>
          <Menu.Separator className={styles.narrowOnly} />
          <Menu.Item onClick={copySheet}>
            <ListBulletsIcon size={ICON_SIZE} aria-hidden="true" /> Copy sheet as text
          </Menu.Item>
          <Menu.Item onClick={onExportSheet}>
            <DownloadSimpleIcon size={ICON_SIZE} aria-hidden="true" /> Download
          </Menu.Item>
        </Menu>
      </header>
      <CodeMirrorEditor
        lines={sheet.lines}
        displaySettings={sheet.display}
        onLinesChange={libraryStore.replaceLines}
        onFocusLibraryFilter={onFocusLibraryFilter}
        onLeaveEditor={onLeave}
        onActiveResultChange={setActiveResult}
        onExportSheet={onExportSheet}
      />
      {deleting && (
        <DeleteConfirmation
          title={derivedTitle(sheet)}
          onCancel={() => setDeleting(false)}
          onConfirm={() => {
            setDeleting(false);
            libraryStore.delete(sheet.id);
          }}
        />
      )}
      <ShareSheetDialog
        sheetId={sharing ? sheet.id : null}
        triggerRef={shareTrigger}
        onClose={() => setSharing(false)}
      />
    </div>
  );
}
