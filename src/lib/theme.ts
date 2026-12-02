export type Theme = "light" | "dark";
export const THEME_STORAGE_KEY = "theme";
/** Window event fired after setTheme applies a theme; `detail` is the new Theme. */
export const THEME_CHANGE_EVENT = "theme-change";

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
  const win = doc.defaultView;
  if (win) win.dispatchEvent(new win.CustomEvent<Theme>(THEME_CHANGE_EVENT, { detail: theme }));
}

export const themeInitScript = `(function(){try{var t=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)});if(t==="light"||t==="dark"){document.documentElement.dataset.theme=t;}}catch(e){}})();`;
