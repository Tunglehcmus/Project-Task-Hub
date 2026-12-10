import { create } from "zustand";
import { persist } from "zustand/middleware";
import { applyTheme, getInitialTheme, type Theme } from "@/lib/theme";

interface ThemeState {
  theme: Theme;
  toggle: () => void;
  setTheme: (theme: Theme) => void;
}

/**
 * Theme store (light/dark) persisted to localStorage under the "theme" key —
 * the SAME key the previous useTheme hook used, so existing settings survive.
 *
 * The class on <html> is the source of truth for CSS. We toggle it whenever the
 * theme changes (setTheme/toggle) and again after persist rehydrates, so the
 * `.dark` class always matches the stored value with no flash.
 *
 * Initializer falls back to getInitialTheme() (localStorage → prefers-color-scheme),
 * matching the old hook exactly for the first paint before rehydration runs.
 */
export const useThemeStore = create<ThemeState>()(
  persist(
    (set, get) => ({
      theme: getInitialTheme(),
      setTheme: (theme) => {
        applyTheme(theme);
        set({ theme });
      },
      toggle: () => {
        const next: Theme = get().theme === "dark" ? "light" : "dark";
        get().setTheme(next);
      },
    }),
    {
      name: "theme",
      partialize: (s) => ({ theme: s.theme }),
      onRehydrateStorage: () => (state) => {
        // Re-assert the <html> class once the persisted value is loaded.
        applyTheme(state?.theme ?? getInitialTheme());
      },
    },
  ),
);
