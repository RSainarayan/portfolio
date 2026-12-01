"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { filterCommands, getCommands, type Command } from "@/lib/commands";
import { profile } from "@/data/profile";
import { getEffectiveTheme, setTheme } from "@/lib/theme";

const OPEN_EVENT = "open-command-menu";

function useMounted() {
  const [m, setM] = useState(false);
  useEffect(() => setM(true), []);
  return m;
}

export function CommandMenuTrigger() {
  const [isMac, setIsMac] = useState<boolean | null>(null);
  useEffect(() => {
    setIsMac(/Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent));
  }, []);
  if (isMac === null) return null;
  return (
    <button
      type="button"
      aria-label="Open quick menu"
      aria-keyshortcuts="Meta+K Control+K"
      onClick={() => window.dispatchEvent(new CustomEvent(OPEN_EVENT))}
      className="inline-flex h-9 items-center rounded-full border border-line px-3 text-xs font-medium text-ink-muted transition-colors hover:text-ink"
    >
      {isMac ? "⌘K" : "Ctrl K"}
    </button>
  );
}

export function CommandMenu() {
  const mounted = useMounted();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [status, setStatus] = useState("");
  const returnFocus = useRef<HTMLElement | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  const listId = useId();
  const titleId = useId();

  const all = useMemo(() => getCommands(), []);
  const results = useMemo(() => filterCommands(all, query), [all, query]);

  const openMenu = useCallback(() => {
    returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setQuery("");
    setActive(0);
    setStatus("");
    setOpen(true);
  }, []);

  const close = useCallback(() => {
    setOpen(false);
    const el = returnFocus.current;
    returnFocus.current = null;
    el?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (open) close();
        else openMenu();
      }
    };
    const onOpen = () => openMenu();
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_EVENT, onOpen);
    };
  }, [open, close, openMenu]);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    inputRef.current?.focus();
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => keyRef.current(e);
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [open]);

  if (!mounted || !open) return null;

  const run = (cmd: Command) => {
    if (cmd.id.startsWith("go:")) {
      const id = cmd.id.slice(3);
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      document.getElementById(id)?.scrollIntoView({ behavior: reduced ? "auto" : "smooth" });
      history.replaceState(null, "", `#${id}`);
      close();
    } else if (cmd.id === "copy-email") {
      const email = `${profile.email.user}@${profile.email.domain}`;
      const fail = () => setStatus(`Copy failed. Email: ${email}`);
      try {
        navigator.clipboard.writeText(email).then(() => setStatus("Email copied"), fail);
      } catch {
        fail();
      }
    } else if (cmd.id === "open-linkedin" || cmd.id === "open-github") {
      const url = cmd.id === "open-linkedin" ? profile.links.linkedin : profile.links.github;
      window.open(url, "_blank", "noopener,noreferrer");
      close();
    } else if (cmd.id === "toggle-theme") {
      setTheme(getEffectiveTheme() === "dark" ? "light" : "dark");
      close();
    }
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === "Escape") {
      e.preventDefault();
      close();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      if (results.length) setActive((a) => (a + 1) % results.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (results.length) setActive((a) => (a - 1 + results.length) % results.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const cmd = results[active];
      if (cmd) run(cmd);
    } else if (e.key === "Tab") {
      const f = dialogRef.current?.querySelectorAll<HTMLElement>("input, button:not([disabled]), [tabindex='0']");
      if (!f || f.length === 0) return;
      const first = f[0];
      const last = f[f.length - 1];
      const cur = document.activeElement as HTMLElement | null;
      if (!cur || !dialogRef.current?.contains(cur)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      } else if (e.shiftKey && cur === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && cur === last) {
        e.preventDefault();
        first.focus();
      }
    }
  };

  keyRef.current = onKeyDown;

  const activeId = results[active] ? `${listId}-${results[active].id}` : undefined;

  return (
    <div
      data-testid="command-backdrop"
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 px-4 pt-[15vh]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onMouseDown={(e) => {
          if (e.target !== inputRef.current) e.preventDefault();
        }}
        className="w-full max-w-lg overflow-hidden rounded-xl border border-line bg-surface text-ink shadow-2xl"
      >
        <h2 id={titleId} className="sr-only">
          Quick menu
        </h2>
        <input
          ref={inputRef}
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={activeId}
          aria-autocomplete="list"
          aria-label="Search commands"
          placeholder="Type a command…"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          className="w-full border-b border-line bg-transparent px-4 py-3 text-base text-ink placeholder:text-ink-muted focus:outline-none"
        />
        <ul id={listId} role="listbox" aria-label="Commands" className="max-h-72 overflow-y-auto p-2">
          {results.map((c, i) => (
            <li
              key={c.id}
              id={`${listId}-${c.id}`}
              role="option"
              aria-selected={i === active}
              onMouseEnter={() => setActive(i)}
              onClick={() => run(c)}
              className={`cursor-pointer rounded-md px-3 py-2 text-sm ${
                i === active ? "bg-accent text-canvas" : "text-ink"
              }`}
            >
              {c.label}
            </li>
          ))}
        </ul>
        {results.length === 0 && <p className="px-4 pb-4 text-sm text-ink-muted">No results</p>}
        <div role="status" aria-live="polite" className="px-4 pb-3 text-sm text-ink-muted empty:hidden">
          {status}
        </div>
      </div>
    </div>
  );
}
