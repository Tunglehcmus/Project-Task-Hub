export type Theme = "dark" | "light";
const KEY = "theme";

function prefersDark() {
  return (
    typeof window !== "undefined" &&
    !!window.matchMedia?.("(prefers-color-scheme: dark)").matches
  );
}

/**
 * Reads the persisted theme. Used by main.tsx BEFORE render (flash prevention)
 * and by the Zustand theme store's initializer.
 *
 * Supports two on-disk formats under the same "theme" key:
 *  - legacy raw string ("dark" | "light") written by the old useTheme hook
 *  - the JSON envelope `{ "state": { "theme": "dark" }, "version": 0 }`
 *    written by zustand's persist middleware
 * so existing settings survive the migration and there is no theme flash.
 */
export function getInitialTheme(): Theme {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw === "dark" || raw === "light") return raw;
    if (raw) {
      const parsed = JSON.parse(raw) as { state?: { theme?: unknown } };
      const t = parsed?.state?.theme;
      if (t === "dark" || t === "light") return t;
    }
  } catch {
    /* ignore */
  }
  return prefersDark() ? "dark" : "light";
}

export function applyTheme(theme: Theme) {
  document.documentElement.classList.toggle("dark", theme === "dark");
}
