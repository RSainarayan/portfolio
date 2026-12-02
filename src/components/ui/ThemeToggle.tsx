"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import { getEffectiveTheme, setTheme, THEME_CHANGE_EVENT, type Theme } from "@/lib/theme";

export function ThemeToggle() {
  const [theme, setThemeState] = useState<Theme | null>(null);

  useEffect(() => {
    setThemeState(getEffectiveTheme());
    // Stay in sync with every other way the theme can change (the other toggle
    // instance, the quick menu's "Toggle theme" command).
    const onChange = (e: Event) => {
      const detail = (e as CustomEvent<Theme>).detail;
      setThemeState(detail === "light" || detail === "dark" ? detail : getEffectiveTheme());
    };
    window.addEventListener(THEME_CHANGE_EVENT, onChange);
    return () => window.removeEventListener(THEME_CHANGE_EVENT, onChange);
  }, []);

  if (theme === null) return null;

  const next: Theme = theme === "dark" ? "light" : "dark";
  return (
    <button
      type="button"
      aria-label={`Switch to ${next} theme`}
      onClick={() => {
        // Decide from the live document, not possibly stale local state.
        setTheme(getEffectiveTheme() === "dark" ? "light" : "dark");
      }}
      className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-line text-ink-muted transition-colors hover:text-ink"
    >
      {theme === "dark" ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />}
    </button>
  );
}
