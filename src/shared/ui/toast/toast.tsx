import { useEffect, useState, type ReactElement } from "react";

import { Toast as ToastParts, type ToastObject, type ToastRootProps } from "@base-ui/react/toast";
import { XIcon } from "@phosphor-icons/react";

import { Button } from "@/shared/ui/button";

import type { ToastData, ToastPlacement, ToastSize } from "./toast-manager";

import { cssVars, cx, borders } from "#styles";
import styles from "./toast.module.css";

const SIZE_CLASS = {
  s: styles.sizeS,
  m: styles.sizeM,
} satisfies Record<ToastSize, string>;

const ROUNDED_CLASS = {
  s: borders.roundedS,
  m: borders.roundedM,
} satisfies Record<ToastSize, string>;

const PLACEMENT_CLASS = {
  fixed: styles.placementFixed,
  inline: styles.placementInline,
} satisfies Record<ToastPlacement, string>;

const DEFAULT_DATA: ToastData = { size: "m", dismissible: true, ring: false };

type ToastProps = {
  toast: ToastObject<ToastData>;
  placement: ToastPlacement;
  swipeDirection: ToastRootProps["swipeDirection"];
  defaultTimeout: number;
};

function useWindowBlurred(): boolean {
  const [blurred, setBlurred] = useState(() => !document.hasFocus());
  useEffect(() => {
    const sync = () => setBlurred(!document.hasFocus());
    window.addEventListener("focus", sync);
    window.addEventListener("blur", sync);
    return () => {
      window.removeEventListener("focus", sync);
      window.removeEventListener("blur", sync);
    };
  }, []);
  return blurred;
}

export function Toast({
  toast,
  placement,
  swipeDirection,
  defaultTimeout,
}: ToastProps): ReactElement {
  const data = toast.data ?? DEFAULT_DATA;
  const blurred = useWindowBlurred();

  return (
    <ToastParts.Root
      toast={toast}
      swipeDirection={swipeDirection}
      className={cx(
        styles.root,
        PLACEMENT_CLASS[placement],
        SIZE_CLASS[data.size],
        ROUNDED_CLASS[data.size],
      )}
      data-ring={data.ring || undefined}
      data-paused={blurred || undefined}
      style={cssVars({ "--_toast-timeout": `${toast.timeout ?? defaultTimeout}ms` })}
    >
      <ToastParts.Content className={styles.content}>
        <ToastParts.Description className={styles.message} />
        <ToastParts.Action render={<Button size="s" variant="secondary" />} />
        {data.secondaryAction ? (
          <Button size="s" variant="secondary" onClick={data.secondaryAction.run}>
            {data.secondaryAction.label}
          </Button>
        ) : null}
        {data.dismissible ? (
          <ToastParts.Close aria-label="Close" className={cx(styles.close, borders.roundedS)}>
            <XIcon size={16} aria-hidden="true" />
          </ToastParts.Close>
        ) : null}
      </ToastParts.Content>
    </ToastParts.Root>
  );
}
