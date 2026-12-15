import type { ReactElement } from "react";

import { cx } from "#styles";
import styles from "./logo.module.css";

import markSvg from "@/assets/logo.svg?raw";

type LogoProps = {
  variant?: "wordmark" | "mark";
  decorative?: boolean;
  className?: string;
};

export function Logo({
  variant = "wordmark",
  decorative = false,
  className,
}: LogoProps): ReactElement {
  if (variant === "mark") {
    return (
      <span
        className={cx(styles.root, className)}
        aria-hidden={decorative || undefined}
        dangerouslySetInnerHTML={{ __html: markSvg }}
      />
    );
  }

  return (
    <span className={cx(styles.root, className)} aria-hidden={decorative || undefined}>
      <span className={styles.mark} aria-hidden dangerouslySetInnerHTML={{ __html: markSvg }} />
      <span className={styles.name}>calcout</span>
    </span>
  );
}
