export type Theme = "light" | "dark";
export const THEME_STORAGE_KEY = "theme";

function safeStorage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function getEffectiveTheme(doc: Document = document, win: Window = window): Theme {
  const attr = doc.documentElement.dataset.theme;
  if (attr === "light" || attr === "dark") return attr;
  return win.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

export function setTheme(
  theme: Theme,
  doc: Document = document,
  storage: Storage | null = safeStorage(),
): void {
  doc.documentElement.dataset.theme = theme;
  try {
    storage?.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // storage unavailable: the attribute still applies for this page view
  }
}

export const themeInitScript = `(function(){try{var t=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)});if(t==="light"||t==="dark"){document.documentElement.dataset.theme=t;}}catch(e){}})();`;
