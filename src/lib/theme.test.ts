import { describe, it, expect } from "vitest";
import { getEffectiveTheme, setTheme, themeInitScript, THEME_CHANGE_EVENT } from "./theme";

function win(light: boolean) {
  return { matchMedia: () => ({ matches: light }) } as unknown as Window;
}
function freshDoc() {
  const d = document.implementation.createHTMLDocument("t");
  return d;
}
function fakeStorage(value: string | null, throws = false): Storage {
  return {
    getItem: () => {
      if (throws) throw new Error("denied");
      return value;
    },
    setItem: () => {
      if (throws) throw new Error("denied");
    },
  } as unknown as Storage;
}
function runInit(storage: Storage) {
  const d = freshDoc();
  new Function("document", "localStorage", themeInitScript)(d, storage);
  return d.documentElement.dataset.theme;
}

describe("getEffectiveTheme", () => {
  it("attribute wins over media query", () => {
    const d = freshDoc();
    d.documentElement.dataset.theme = "dark";
    expect(getEffectiveTheme(d, win(true))).toBe("dark");
  });
  it("media light with no attribute is light", () => {
    expect(getEffectiveTheme(freshDoc(), win(true))).toBe("light");
  });
  it("media dark with no attribute is dark", () => {
    expect(getEffectiveTheme(freshDoc(), win(false))).toBe("dark");
  });
});

describe("setTheme", () => {
  it("sets attribute and stores", () => {
    const d = freshDoc();
    const store: Record<string, string> = {};
    const s = { setItem: (k: string, v: string) => (store[k] = v) } as unknown as Storage;
    setTheme("light", d, s);
    expect(d.documentElement.dataset.theme).toBe("light");
    expect(store.theme).toBe("light");
  });
  it("swallows storage errors", () => {
    const d = freshDoc();
    expect(() => setTheme("light", d, fakeStorage(null, true))).not.toThrow();
    expect(d.documentElement.dataset.theme).toBe("light");
  });
});

describe("setTheme event", () => {
  it("dispatches theme-change on window with the new theme", () => {
    const seen: string[] = [];
    const on = (e: Event) => seen.push((e as CustomEvent<string>).detail);
    window.addEventListener(THEME_CHANGE_EVENT, on);
    try {
      setTheme("light", document, null);
      setTheme("dark", document, null);
    } finally {
      window.removeEventListener(THEME_CHANGE_EVENT, on);
    }
    expect(THEME_CHANGE_EVENT).toBe("theme-change");
    expect(seen).toEqual(["light", "dark"]);
  });
});

describe("themeInitScript", () => {
  it("applies stored light", () => expect(runInit(fakeStorage("light"))).toBe("light"));
  it("ignores invalid values", () => expect(runInit(fakeStorage("purple"))).toBeUndefined());
  it("does not throw with throwing storage", () => {
    expect(() => runInit(fakeStorage(null, true))).not.toThrow();
  });
});
