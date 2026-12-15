import { Button as ButtonPrimitive, type ButtonProps } from "@base-ui/react/button";

import { cx, borders } from "#styles";
import styles from "./button.module.css";

type Size = "s" | "m" | "icon-s";
type Variant = "primary" | "secondary" | "outline" | "destructive" | "ghost";

type Props = ButtonProps & {
  size?: Size;
  variant?: Variant;
  className?: string;
};

const VARIANT_CLASS = {
  primary: styles.variantPrimary,
  secondary: styles.variantSecondary,
  outline: styles.variantOutline,
  destructive: styles.variantDestructive,
  ghost: styles.variantGhost,
} satisfies Record<Variant, string>;

const SIZE_CLASS = {
  s: styles.sizeS,
  m: styles.sizeM,
  "icon-s": styles.sizeIconS,
} satisfies Record<Size, string>;

const ROUNDED_CLASS = {
  s: borders.roundedS,
  m: borders.roundedM,
  "icon-s": borders.roundedS,
} satisfies Record<Size, string>;

export function Button({ children, variant = "primary", size = "m", className, ...props }: Props) {
  return (
    <ButtonPrimitive
      className={cx(
        styles.root,
        VARIANT_CLASS[variant],
        SIZE_CLASS[size],
        ROUNDED_CLASS[size],
        className,
      )}
      {...props}
    >
      {children}
    </ButtonPrimitive>
  );
}
