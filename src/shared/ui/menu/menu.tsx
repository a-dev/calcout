import type { ReactElement, ReactNode, Ref } from "react";

import { Menu as MenuPrimitive, type MenuTriggerProps } from "@base-ui/react/menu";

import { cx, borders } from "#styles";
import styles from "./menu.module.css";

type MenuProps = {
  trigger: MenuTriggerProps["render"];
  triggerRef?: Ref<HTMLButtonElement>;
  triggerClassName?: string;
  label: string;
  align?: "start" | "end";
  children: ReactNode;
};

export function Menu({
  trigger,
  triggerRef,
  triggerClassName,
  label,
  align = "end",
  children,
}: MenuProps) {
  return (
    <MenuPrimitive.Root>
      <MenuPrimitive.Trigger
        ref={triggerRef}
        render={trigger}
        className={triggerClassName}
        aria-label={label}
      />
      <MenuPrimitive.Portal>
        <MenuPrimitive.Positioner align={align} sideOffset={4} className={styles.positioner}>
          <MenuPrimitive.Popup className={cx(styles.popup, borders.roundedS)}>
            {children}
          </MenuPrimitive.Popup>
        </MenuPrimitive.Positioner>
      </MenuPrimitive.Portal>
    </MenuPrimitive.Root>
  );
}

type MenuItemProps = {
  className?: string;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
};

function Item({ className, disabled, onClick, children }: MenuItemProps): ReactElement {
  return (
    <MenuPrimitive.Item
      className={cx(styles.item, borders.roundedXs, className)}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </MenuPrimitive.Item>
  );
}

type MenuCheckboxItemProps = {
  className?: string;
  label?: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  children: ReactNode;
};

function CheckboxItem({
  className,
  label,
  checked,
  onCheckedChange,
  children,
}: MenuCheckboxItemProps) {
  return (
    <MenuPrimitive.CheckboxItem
      className={cx(styles.item, borders.roundedXs, className)}
      aria-label={label}
      checked={checked}
      onCheckedChange={onCheckedChange}
      closeOnClick
    >
      <span className={styles.check} aria-hidden="true">
        {checked ? "✓" : ""}
      </span>
      {children}
    </MenuPrimitive.CheckboxItem>
  );
}

function Separator({ className }: { className?: string }) {
  return <MenuPrimitive.Separator className={cx(styles.separator, className)} />;
}

Menu.Item = Item;
Menu.CheckboxItem = CheckboxItem;
Menu.Separator = Separator;
