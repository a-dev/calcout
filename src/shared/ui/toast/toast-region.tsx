import type { ReactElement } from "react";

import { Toast as ToastParts, type ToastRootProps } from "@base-ui/react/toast";

import { Toast } from "./toast";
import {
  DEFAULT_TIMEOUT,
  toastManagers,
  type ToastData,
  type ToastPlacement,
} from "./toast-manager";

import styles from "./toast.module.css";

const FIXED_SWIPE: ToastRootProps["swipeDirection"] = ["down", "right"];
const INLINE_SWIPE: ToastRootProps["swipeDirection"] = [];

type ToastRegionProps = { placement: ToastPlacement };

export function ToastRegion({ placement }: ToastRegionProps): ReactElement {
  return placement === "fixed" ? <FixedRegion /> : <InlineRegion />;
}

function FixedRegion(): ReactElement {
  return (
    <ToastParts.Provider toastManager={toastManagers.fixed} limit={3} timeout={DEFAULT_TIMEOUT.m}>
      <ToastParts.Portal>
        <ToastParts.Viewport className={styles.viewportFixed}>
          <ToastList placement="fixed" swipeDirection={FIXED_SWIPE} />
        </ToastParts.Viewport>
      </ToastParts.Portal>
    </ToastParts.Provider>
  );
}

function InlineRegion(): ReactElement {
  return (
    <ToastParts.Provider toastManager={toastManagers.inline} limit={1} timeout={DEFAULT_TIMEOUT.m}>
      <ToastParts.Viewport className={styles.viewportInline}>
        <ToastList placement="inline" swipeDirection={INLINE_SWIPE} />
      </ToastParts.Viewport>
    </ToastParts.Provider>
  );
}

type ToastListProps = {
  placement: ToastPlacement;
  swipeDirection: ToastRootProps["swipeDirection"];
};

function ToastList({ placement, swipeDirection }: ToastListProps): ReactElement {
  const { toasts } = ToastParts.useToastManager<ToastData>();
  return (
    <>
      {toasts.map((toast) => (
        <Toast
          key={toast.id}
          toast={toast}
          placement={placement}
          swipeDirection={swipeDirection}
          defaultTimeout={DEFAULT_TIMEOUT.m}
        />
      ))}
    </>
  );
}
