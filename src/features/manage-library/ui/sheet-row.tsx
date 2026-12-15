import { useId, type ReactElement } from "react";

import { CopyIcon, TrashIcon } from "@phosphor-icons/react";

import { displayTitle, libraryStore } from "../../../entities/library";
import { derivedTitle, type Sheet } from "../../../entities/sheet";
import { Button } from "../../../shared/ui";

import { cx, borders, utils } from "#styles";
import styles from "./manage-library.module.css";

type SheetRowProps = {
  sheet: Sheet;
  active: boolean;
  onRequestDelete: () => void;
};

const ICON_SIZE = 16;

export function SheetRow({ sheet, active, onRequestDelete }: SheetRowProps): ReactElement {
  const titleId = useId();
  const title = displayTitle(sheet);

  const actions = (
    <span className={styles.rowActions}>
      <Button
        variant="ghost"
        size="icon-s"
        className={styles.rowAction}
        aria-label="Duplicate"
        aria-describedby={titleId}
        title="Duplicate"
        onClick={() => libraryStore.duplicate(sheet.id)}
      >
        <CopyIcon size={ICON_SIZE} aria-hidden="true" />
      </Button>
      <Button
        variant="ghost"
        size="icon-s"
        className={styles.rowAction}
        aria-label="Delete"
        aria-describedby={titleId}
        title="Delete"
        onClick={onRequestDelete}
      >
        <TrashIcon size={ICON_SIZE} aria-hidden="true" />
      </Button>
    </span>
  );

  if (!active) {
    return (
      <div className={cx(styles.inactiveRow, borders.roundedS)}>
        <button
          id={titleId}
          className={cx(styles.openSheet, borders.roundedS)}
          type="button"
          onClick={() => libraryStore.open(sheet.id)}
        >
          {title}
        </button>
        {actions}
      </div>
    );
  }

  return (
    <div className={cx(styles.activeRow, borders.roundedS)}>
      <span id={titleId} className={utils.visuallyHidden}>
        {title}
      </span>
      <input
        className={cx(styles.title, borders.roundedXs)}
        aria-label="Sheet title"
        value={sheet.title ?? ""}
        placeholder={derivedTitle(sheet)}
        onChange={(event) => libraryStore.renameSheet(event.target.value)}
      />
      {actions}
    </div>
  );
}
