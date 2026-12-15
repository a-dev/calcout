import type { ReactElement } from "react";

import { cx, utils } from "#styles";
import styles from "./sheet-skeleton.module.css";

const LINES = [0, 1, 2, 3, 4];

export function SheetSkeleton(): ReactElement {
  return (
    <div className={styles.root} aria-hidden="true">
      <div className={styles.header}>
        <span className={cx(utils.placeholder, styles.title)} />
      </div>
      <div className={styles.lines}>
        {LINES.map((line) => (
          <span key={line} className={cx(utils.placeholder, styles.line)} />
        ))}
      </div>
    </div>
  );
}
