export const THEME_STORAGE_KEY = "calcout-theme";
export const THEME_ATTRIBUTE = "data-theme";
export const THEME_PREFERENCE_ATTRIBUTE = "data-theme-preference";
export const THEME_MEDIA_QUERY = "(prefers-color-scheme: dark)";

export const THEME_PREFERENCES = ["light", "dark", "system"] as const;

export type ThemePreference = (typeof THEME_PREFERENCES)[number];
export type ResolvedTheme = Exclude<ThemePreference, "system">;

export const THEME_COLORS: Record<ResolvedTheme, string> = {
  light: "#f9f9fa",
  dark: "#1a1c20",
};

function canUseDOM() {
  return typeof document !== "undefined";
}

function canUseStorage() {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

export function isThemePreference(value: unknown): value is ThemePreference {
  return typeof value === "string" && THEME_PREFERENCES.includes(value as ThemePreference);
}

export function normalizeThemePreference(value: unknown): ThemePreference {
  return isThemePreference(value) ? value : "system";
}

export function resolveSystemTheme(): ResolvedTheme {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return "light";
  }

  return window.matchMedia(THEME_MEDIA_QUERY).matches ? "dark" : "light";
}

export function resolveThemePreference(preference: ThemePreference): ResolvedTheme {
  if (preference === "system") {
    return resolveSystemTheme();
  }

  return preference;
}

export function readStoredThemePreference(): ThemePreference {
  if (!canUseStorage()) {
    return "system";
  }

  try {
    return normalizeThemePreference(window.localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return "system";
  }
}

export function writeStoredThemePreference(preference: ThemePreference) {
  if (!canUseStorage()) {
    return;
  }

  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, preference);
  } catch {}
}

function syncThemeColor(theme: ResolvedTheme, doc: Document | null) {
  if (!doc) return;
  const color = THEME_COLORS[theme];
  for (const meta of doc.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    meta.content = color;
  }
}

export function applyThemePreference(
  preference: ThemePreference,
  root = canUseDOM() ? document.documentElement : null,
) {
  const resolvedTheme = resolveThemePreference(preference);

  if (!root) {
    return resolvedTheme;
  }

  root.setAttribute(THEME_PREFERENCE_ATTRIBUTE, preference);
  root.setAttribute(THEME_ATTRIBUTE, resolvedTheme);
  root.style.colorScheme = resolvedTheme;
  syncThemeColor(resolvedTheme, root.ownerDocument);

  return resolvedTheme;
}

export function createThemeBootstrapScript() {
  return `(() => {
		const storageKey = ${JSON.stringify(THEME_STORAGE_KEY)};
		const themeAttribute = ${JSON.stringify(THEME_ATTRIBUTE)};
		const preferenceAttribute = ${JSON.stringify(THEME_PREFERENCE_ATTRIBUTE)};
		const darkQuery = ${JSON.stringify(THEME_MEDIA_QUERY)};
		const allowed = ${JSON.stringify(THEME_PREFERENCES)};
		const themeColors = ${JSON.stringify(THEME_COLORS)};
		const normalize = (value) => allowed.includes(value) ? value : 'system';
		const resolve = (preference) => {
			if (preference !== 'system') {
				return preference;
			}

			return window.matchMedia?.(darkQuery).matches ? 'dark' : 'light';
		};
		const syncMeta = (theme) => {
			const color = themeColors[theme];
			for (const meta of document.querySelectorAll('meta[name="theme-color"]')) {
				meta.setAttribute("content", color);
			}
		};

		let preference = 'system';

		try {
			preference = normalize(window.localStorage.getItem(storageKey));
		} catch {
			preference = 'system';
		}

		const resolvedTheme = resolve(preference);
		const root = document.documentElement;

		root.setAttribute(preferenceAttribute, preference);
		root.setAttribute(themeAttribute, resolvedTheme);
		root.style.colorScheme = resolvedTheme;
		syncMeta(resolvedTheme);
		window.matchMedia?.(darkQuery).addEventListener("change", () => {
			if (root.getAttribute(preferenceAttribute) !== "system") return;
			const theme = resolve("system");
			root.setAttribute(themeAttribute, theme);
			root.style.colorScheme = theme;
			syncMeta(theme);
		});
	})();`;
}
