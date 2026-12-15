import { Toast, type ToastManager } from "@base-ui/react/toast";

export type ToastSize = "s" | "m";
export type ToastPlacement = "fixed" | "inline";
export type ToastAction = { label: string; run: () => void };

export type ToastData = {
  size: ToastSize;
  dismissible: boolean;
  ring: boolean;
  secondaryAction?: ToastAction;
};

export type ToastOptions = {
  size?: ToastSize;
  placement?: ToastPlacement;
  timeout?: number;
  priority?: "low" | "high";
  dismissible?: boolean;
  action?: ToastAction;
  secondaryAction?: ToastAction;
  id?: string;
  onClose?: () => void;
};

export const DEFAULT_TIMEOUT = { m: 5000, s: 2000 } satisfies Record<ToastSize, number>;

const DEFAULT_DISMISSIBLE = { m: true, s: false } satisfies Record<ToastSize, boolean>;

export const toastManagers = {
  fixed: Toast.createToastManager<ToastData>(),
  inline: Toast.createToastManager<ToastData>(),
} satisfies Record<ToastPlacement, ToastManager<ToastData>>;

export function showToast(message: string, options: ToastOptions = {}): string {
  const size = options.size ?? "m";
  const placement = options.placement ?? "fixed";
  const timeout = options.timeout ?? DEFAULT_TIMEOUT[size];
  const action = options.action;
  return toastManagers[placement].add({
    description: message,
    timeout,
    priority: options.priority ?? "low",
    data: {
      size,
      dismissible: options.dismissible ?? DEFAULT_DISMISSIBLE[size],
      ring: size === "m" && timeout > 0,
      ...(options.secondaryAction === undefined
        ? {}
        : { secondaryAction: options.secondaryAction }),
    },
    ...(options.id === undefined ? {} : { id: options.id }),
    ...(options.onClose === undefined ? {} : { onClose: options.onClose }),
    ...(action === undefined
      ? {}
      : { actionProps: { children: action.label, onClick: action.run } }),
  });
}

export function closeToast(id?: string): void {
  toastManagers.fixed.close(id);
  toastManagers.inline.close(id);
}

export function resetToasts(): void {
  closeToast();
}
