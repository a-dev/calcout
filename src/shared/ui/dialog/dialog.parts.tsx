import type { ReactNode } from "react";

import {
  Dialog as DialogPrimitive,
  type DialogRootProps,
  type DialogTriggerProps,
  type DialogPopupProps,
} from "@base-ui/react";
import { XIcon } from "@phosphor-icons/react";

import { cx, borders } from "#styles";
import styles from "./dialog.module.css";

export type DialogTrigger = DialogTriggerProps["render"];

type Props = {
  trigger?: DialogTrigger;
  triggerIsNativeButton?: boolean;
  handle?: DialogRootProps["handle"];
  modal?: DialogRootProps["modal"];
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: DialogRootProps["onOpenChange"];
  dismissible?: boolean;
  title?: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  showCloseButton?: boolean;
  initialFocus?: DialogPopupProps["initialFocus"];
  finalFocus?: DialogPopupProps["finalFocus"];
  classNames?: {
    backdrop?: string;
    popup?: string;
  };
  onClose?: () => void;
};

export function DialogRoot({
  trigger,
  triggerIsNativeButton = false,
  handle,
  modal = true,
  open,
  defaultOpen,
  onOpenChange,
  dismissible = true,
  title,
  description,
  children,
  footer,
  showCloseButton = true,
  initialFocus,
  finalFocus,
  classNames,
  onClose,
}: Props) {
  return (
    <DialogPrimitive.Root
      handle={handle}
      modal={modal}
      open={open}
      defaultOpen={defaultOpen}
      disablePointerDismissal={!dismissible}
      onOpenChange={(value, eventDetails) => {
        onOpenChange?.(value, eventDetails);
        if (value === false) onClose?.();
      }}
    >
      {trigger && <DialogPrimitive.Trigger nativeButton={triggerIsNativeButton} render={trigger} />}
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop className={cx(styles.backdrop, classNames?.backdrop)} />
        <DialogPrimitive.Popup
          className={cx(styles.popup, borders.roundedM, classNames?.popup)}
          initialFocus={initialFocus}
          finalFocus={finalFocus}
          data-testid="ui-dialog-popup"
        >
          {(title || description) && (
            <header className={styles.header}>
              {title && (
                <DialogPrimitive.Title className={styles.title}>{title}</DialogPrimitive.Title>
              )}
              {description && (
                <DialogPrimitive.Description className={styles.description}>
                  {description}
                </DialogPrimitive.Description>
              )}
            </header>
          )}

          {children && <div className={styles.body}>{children}</div>}

          {footer && <footer className={styles.footer}>{footer}</footer>}

          {showCloseButton && (
            <DialogPrimitive.Close
              aria-label="Close"
              className={cx(styles.close, borders.roundedS)}
              data-testid="ui-dialog-close"
            >
              <XIcon size={20} aria-hidden="true" />
            </DialogPrimitive.Close>
          )}
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
