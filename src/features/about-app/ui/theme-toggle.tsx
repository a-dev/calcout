import { useEffect, useState, type ReactElement } from "react";

import { MonitorIcon, MoonIcon, SunIcon } from "@phosphor-icons/react";

import {
  applyThemePreference,
  normalizeThemePreference,
  readStoredThemePreference,
  THEME_PREFERENCE_ATTRIBUTE,
  THEME_PREFERENCES,
  writeStoredThemePreference,
  type ThemePreference,
} from "../../../shared/lib/theme";
import { Toggle, ToggleGroup } from "../../../shared/ui";

import styles from "./theme-toggle.module.css";

const LABEL: Record<ThemePreference, string> = {
  light: "Light",
  dark: "Dark",
  system: "System",
};

const ICON = {
  light: SunIcon,
  dark: MoonIcon,
  system: MonitorIcon,
} satisfies Record<ThemePreference, typeof SunIcon>;

const ICON_SIZE = 16;

function currentPreference(): ThemePreference {
  if (typeof document === "undefined") return "system";
  return normalizeThemePreference(
    document.documentElement.getAttribute(THEME_PREFERENCE_ATTRIBUTE) ??
      readStoredThemePreference(),
  );
}

export function ThemeToggle(): ReactElement {
  const [preference, setPreference] = useState<ThemePreference>(currentPreference);

  useEffect(() => {
    applyThemePreference(preference);
    writeStoredThemePreference(preference);
  }, [preference]);

  return (
    <ToggleGroup
      className={styles.root}
      aria-label="Theme"
      value={[preference]}
      onValueChange={([chosen]) => {
        if (chosen) setPreference(chosen);
      }}
    >
      {THEME_PREFERENCES.map((option) => {
        const Icon = ICON[option];

        return (
          <Toggle key={option} className={styles.item} value={option} variant="ghost" size="s">
            <Icon size={ICON_SIZE} aria-hidden="true" />
            {LABEL[option]}
          </Toggle>
        );
      })}
    </ToggleGroup>
  );
}
