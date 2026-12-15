import { useId, type RefObject } from "react";

import { EyeIcon, EyeSlashIcon } from "@phosphor-icons/react";

import { Button } from "@/shared/ui";

import { isSharePasswordValid, sharePasswordLength } from "@/entities/sheet";

import { borders, cx } from "#styles";
import styles from "./share-password-field.module.css";

type Props = {
  ref?: RefObject<HTMLInputElement | HTMLTextAreaElement | null>;
  password: string;
  visible: boolean;
  busy: boolean;
  guidanceId: string;
  autoComplete: "new-password" | "off";
  onChange: (value: string) => void;
  onToggle: () => void;
};

export function SharePasswordField({
  ref,
  password,
  visible,
  busy,
  guidanceId,
  autoComplete,
  onChange,
  onToggle,
}: Props) {
  const passwordId = useId();
  const countId = useId();
  const count = sharePasswordLength(password);
  const VisibilityIcon = visible ? EyeSlashIcon : EyeIcon;
  const fieldProps = {
    id: passwordId,
    ref(node: HTMLInputElement | HTMLTextAreaElement | null) {
      if (ref) ref.current = node;
    },
    className: cx(styles.field, borders.roundedS),
    spellCheck: false,
    autoCapitalize: "none",
    autoCorrect: "off",
    autoComplete,
    "aria-describedby": `${guidanceId} ${countId}`,
    value: password,
    readOnly: busy,
    onKeyDown(event: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) {
      if (event.key === "Enter" && !event.nativeEvent.isComposing) {
        event.preventDefault();
        event.currentTarget.form?.requestSubmit();
      }
    },
    onChange(event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) {
      onChange(event.target.value.replace(/[\r\n]/gu, ""));
    },
  };

  return (
    <>
      <div className={styles.passwordHeader}>
        <label htmlFor={passwordId}>Password</label>
        <span
          id={countId}
          className={styles.counter}
          data-length={!isSharePasswordValid(password) ? "short" : count >= 20 ? "long" : "minimum"}
          aria-live="polite"
          aria-atomic="true"
        >
          {count} {count === 1 ? "character" : "characters"}
        </span>
      </div>
      <div className={styles.control}>
        {visible || CSS.supports("-webkit-text-security", "disc") ? (
          <textarea
            {...fieldProps}
            className={cx(styles.field, styles.multiline, borders.roundedS)}
            rows={2}
            data-masked={!visible || undefined}
            onCopy={(event) => {
              if (!visible) event.preventDefault();
            }}
            onCut={(event) => {
              if (!visible) event.preventDefault();
            }}
            onDragStart={(event) => {
              if (!visible) event.preventDefault();
            }}
          />
        ) : (
          <input {...fieldProps} type="password" />
        )}
        <Button
          type="button"
          size="icon-s"
          variant="ghost"
          className={styles.reveal}
          aria-label={visible ? "Hide password" : "Show password"}
          aria-controls={passwordId}
          onClick={() => onToggle()}
        >
          <VisibilityIcon size={20} aria-hidden="true" />
        </Button>
      </div>
    </>
  );
}
