# Interactive Split Layout Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the existing single-column portfolio into a minimal, interactive split layout (sticky identity sidebar, scroll-spy nav, cursor glow, dark/light toggle, ⌘K quick menu) without losing any existing guarantee.

**Architecture:** Same Next.js 15 static export. Pure logic lives in `src/lib/*` (theme, commands, active-section hook) with unit tests; components in `src/components/ui` and `src/components/sections` consume it. Theme is a `data-theme` attribute on `<html>` set before paint by an inline script. No new runtime dependencies.

**Tech Stack:** Next.js 15, React 19, TypeScript, Tailwind v4, lucide-react, Vitest + Testing Library, Playwright + axe.

**Spec:** `docs/superpowers/specs/2026-12-01-interactive-layout-design.md` (extends `docs/superpowers/specs/2026-12-01-portfolio-design.md`)

## Global Constraints

- All rules of the original plan still hold (`docs/superpowers/plans/2026-12-01-portfolio-ai-fullstack.md` → Global Constraints): CV-only facts, no phone number, one h1, skip link, AA contrast in both themes, no horizontal scroll at 360px, static export with env basePath, no `next/font/google`.
- No new runtime dependencies. ⌘K menu, scroll-spy, glow and toggle are hand-built.
- Nothing may start at `opacity: 0`; animate transform only. All motion off under `prefers-reduced-motion: reduce`.
- Pitch copy, verbatim: "Technical lead at Egtrade since February 2024. I build multi-agent AI workflows with LangGraph, RAG and MCP that run in production — and the Java, TypeScript and Python services behind them."
- Desktop breakpoint for the split layout: `lg` (≥1024px). Below it: single column + sticky top bar.
- localStorage access always wrapped in try/catch; key `"theme"`, values `"light" | "dark"`.
- Visual identity: near-black neutral canvas (not navy), cyan accent, system sans stack. No markup/CSS/copy copied from any reference site.

## Review Focus

1. Storage blocked (private mode / disabled cookies): toggle still switches theme for the session, no thrown error → Task 1 test with throwing `localStorage`.
2. Clipboard unavailable (permission denied / insecure context): "Copy email" shows a fallback message that contains the address so it can be copied by hand → Task 3 test with rejecting `navigator.clipboard.writeText`.
3. Keyboard user: Ctrl/⌘+K opens the menu, focus lands in the input, Esc closes and focus returns to the trigger; Tab cannot leave the open dialog → Task 3 tests + Task 5 e2e.
4. Phone (360px) with the new top bar: no horizontal scroll and section headings not hidden under the sticky bar after a nav jump → Task 5 e2e (`scrollWidth`, heading `getBoundingClientRect().top >= barHeight`).
5. JavaScript disabled: all content visible, nav anchors work, theme follows OS; ⌘K and toggle buttons are not rendered as dead controls → Task 2/3 render-before-mount tests (`renderToString` contains no ⌘K/toggle button).

---

### Task 1: Theme system + toggle (and motion fix)

**Files:**
- Create: `src/lib/theme.ts`, `src/lib/theme.test.ts`, `src/components/ui/ThemeToggle.tsx`, `src/components/ui/ThemeToggle.test.tsx`
- Modify: `src/app/globals.css` (token selectors, `hero-in` keyframes), `src/app/layout.tsx` (inline init script, `suppressHydrationWarning` on `<html>`)

**Interfaces (Produces):**
- `export type Theme = "light" | "dark"`
- `export const THEME_STORAGE_KEY = "theme"`
- `export function getEffectiveTheme(doc: Document = document, win: Window = window): Theme` — `data-theme` attribute if set, else `matchMedia("(prefers-color-scheme: light)")` → light, else dark.
- `export function setTheme(theme: Theme, doc: Document = document, storage: Storage | null = safeStorage()): void` — sets attribute; persists, swallowing storage errors.
- `export const themeInitScript: string` — IIFE source: read storage key, if `"light"|"dark"` set `document.documentElement.dataset.theme`; all in try/catch.
- `ThemeToggle()` client component: `<button aria-label="Switch to light theme" | "Switch to dark theme">` with Sun/Moon icon; renders `null` until mounted.

- [ ] **Step 1: Failing tests** — `theme.test.ts`: attribute wins over media query; media `light` with no attribute → `"light"`; no attribute + media dark → `"dark"`; `setTheme("light")` sets `data-theme="light"` and stores `"light"`; `setTheme` with a storage whose `setItem` throws does not throw and still sets the attribute; `themeInitScript` evaluated with stored `"light"` sets attribute, with stored `"purple"` leaves it unset, with throwing storage does not throw. `ThemeToggle.test.tsx`: `renderToString(<ThemeToggle/>)` is `""`; after mount in dark, clicking the button sets `data-theme="light"` and its label becomes "Switch to dark theme".
- [ ] **Step 2:** `npm test -- src/lib/theme src/components/ui/ThemeToggle` → FAIL (modules missing).
- [ ] **Step 3: Implement.** CSS: dark tokens on `:root`; light tokens under `:root[data-theme="light"]` AND `@media (prefers-color-scheme: light) { :root:not([data-theme="dark"]) { … } }` (same values as today's light block); add `color-scheme: dark` / `light` accordingly. Change `@keyframes hero-in` to `transform: translateY(8px)` → `none` only (no opacity). Layout: `<script dangerouslySetInnerHTML={{ __html: themeInitScript }} />` first in `<head>`.
- [ ] **Step 4:** `npm test && npm run lint && npm run build` → PASS.
- [ ] **Step 5: Commit** `feat: add dark/light theme toggle with no-flash init`

### Task 2: Split layout, sidebar, scroll-spy nav, pitch

**Files:**
- Create: `src/lib/useActiveSection.ts`, `src/lib/useActiveSection.test.tsx`, `src/components/ui/Sidebar.tsx`, `src/components/ui/Sidebar.test.tsx`, `src/components/ui/TopBar.tsx`, `src/components/ui/SectionNav.tsx`, `src/components/sections/Contact.tsx`
- Modify: `src/data/profile.ts` (+ `pitch: string`), `src/data/content.test.ts`, `src/app/page.tsx`, `src/app/page.test.tsx`, `src/components/sections/Footer.tsx` (copyright only), `src/components/sections/sections.test.tsx`
- Delete: `src/components/sections/Hero.tsx`, `src/components/sections/Hero.test.tsx`, `src/components/ui/Nav.tsx`, `src/components/ui/Nav.test.tsx` (replaced by Sidebar/TopBar/SectionNav; move their still-valid assertions into the new tests)

**Interfaces:**
- Consumes: `profile`, `navItems`, `ThemeToggle` (Task 1), `EmailLink`, `Badge`.
- Produces:
  - `profile.pitch` (exact copy from Global Constraints)
  - `export function useActiveSection(ids: string[]): string | null` — one `IntersectionObserver` with `rootMargin: "-40% 0px -55% 0px"`; returns id of the most recently intersecting section; `null` before any.
  - `SectionNav({ orientation: "vertical" | "horizontal" })` — `<nav aria-label="Sections">` list of `navItems`; active link gets `aria-current="true"` and accent styling.
  - `Sidebar()` — `<header>` with h1 name, headline, pitch, badges, `SectionNav vertical`, slot for ⌘K button (render `{children}` after nav), ThemeToggle, Email/LinkedIn/GitHub. `lg:sticky lg:top-0 lg:h-screen`.
  - `TopBar({ children })` — `lg:hidden` sticky bar: `SectionNav horizontal` + `{children}` + ThemeToggle.
  - `Contact()` — `<Section id="contact" title="Contact">` with Email/LinkedIn/GitHub, inside `<main>`.

- [ ] **Step 1: Failing tests** — content: `profile.pitch` equals the exact pitch string. `useActiveSection`: with a test IO mock that lets the test fire entries, firing `{target:#experience, isIntersecting:true}` returns `"experience"`. Sidebar: exactly one h1 "Sainarayan Rajasekaran"; shows headline, pitch, "Open to contract roles", "Melbourne, VIC · Open to relocation"; links LinkedIn/GitHub with correct hrefs; nav has one link per `navItems` (count === navItems.length) with `href="#<id>"`; no text contains the CV phone number. page: on the page there is exactly one h1, `#contact` is inside `<main>`, section order about, ai-work, experience, projects, skills, education, built-with, contact; footer has no Email link (copyright only).
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3: Implement.** page.tsx: `<div className="mx-auto max-w-6xl px-6 lg:flex lg:gap-16">` → `<Sidebar>` (lg:w-[40%]) + `<main id="main" className="lg:w-[60%] lg:py-24">` with sections + Contact; `<TopBar>` above for <lg. Sections get `scroll-mt-20 lg:scroll-mt-24`. Remove the "SR" monogram. Keep `Section` component.
- [ ] **Step 4:** `npm test && npm run lint && npm run build` → PASS.
- [ ] **Step 5: Commit** `feat: split layout with sticky sidebar and scroll-spy nav`

### Task 3: ⌘K quick menu

**Files:**
- Create: `src/lib/commands.ts`, `src/lib/commands.test.ts`, `src/components/ui/CommandMenu.tsx`, `src/components/ui/CommandMenu.test.tsx`
- Modify: `src/app/page.tsx` (mount one `CommandMenu`, pass its trigger into Sidebar and TopBar)

**Interfaces:**
- Consumes: `navItems`, `profile.email`, `profile.links`, `setTheme`/`getEffectiveTheme` (Task 1).
- Produces:
  - `export interface Command { id: string; label: string; group: "Go to" | "Actions"; keywords: string[] }`
  - `export function getCommands(): Command[]` — `go:<navId>` "Go to <Label>" for every nav item, then `copy-email` "Copy email", `open-linkedin` "Open LinkedIn", `open-github` "Open GitHub", `toggle-theme` "Toggle dark / light theme".
  - `export function filterCommands(cmds: Command[], query: string): Command[]` — trimmed, case-insensitive substring over label + keywords; empty → all, order preserved.
  - `CommandMenu()` — client component rendering a trigger button (`aria-label="Open quick menu"`, visible text `⌘K` on Mac / `Ctrl K` otherwise, detected after mount) and the dialog. Renders nothing before mount.

- [ ] **Step 1: Failing tests** — commands: ids/labels as above (first is `go:about` "Go to About"; length = navItems.length + 4); `filterCommands(all, "git")` → only `open-github`; `filterCommands(all, "  EMAIL ")` → `copy-email`; `filterCommands(all, "zzz")` → `[]`. CommandMenu: `renderToString` is `""`; after mount, `keydown` Ctrl+K opens a `role="dialog"` with `aria-modal="true"` and an accessible name, focus is on the input; typing "link" leaves one option; ArrowDown/ArrowUp move `aria-selected`; Enter on "Copy email" calls `navigator.clipboard.writeText("shivank2002@gmail.com")` and a `role="status"` region reads "Email copied"; when `writeText` rejects, status contains "shivank2002@gmail.com"; Escape closes and focus returns to the trigger button; Tab from the last focusable element stays inside the dialog; "No results" text when the filter is empty.
- [ ] **Step 2:** `npm test -- src/lib/commands src/components/ui/CommandMenu` → FAIL.
- [ ] **Step 3: Implement.** Listbox pattern: input with `role="combobox"` `aria-controls` the `role="listbox"`, options `role="option"`. Global keydown listener: `(metaKey || ctrlKey) && key.toLowerCase() === "k"` → `preventDefault()` and toggle. Go-to runs `document.getElementById(id)?.scrollIntoView({behavior: reduced ? "auto" : "smooth"})` and `history.replaceState(null, "", "#"+id)`; external links open with `noopener`. Backdrop click closes. Body scroll locked while open.
- [ ] **Step 4:** `npm test && npm run lint && npm run build` → PASS.
- [ ] **Step 5: Commit** `feat: add accessible ⌘K quick menu`

### Task 4: Cursor glow, hover/focus polish, OG accent, AI card spacing

**Files:**
- Create: `src/components/ui/CursorGlow.tsx`, `src/components/ui/CursorGlow.test.tsx`
- Modify: `src/app/page.tsx` (mount CursorGlow), `src/components/ui/Card.tsx`, `src/components/sections/Experience.tsx`, `src/components/sections/AiWork.tsx`, `src/app/opengraph-image.png` (re-render with site cyan `#22d3ee` for the availability line; same layout/text), `scripts/render-og.mjs` (committed generator so the PNG is reproducible)

**Interfaces:** Produces `CursorGlow()` — `aria-hidden` fixed full-screen layer, `pointer-events-none`, updates CSS vars `--glow-x/--glow-y` on `pointermove` via rAF; renders `null` unless `matchMedia("(pointer: fine)")` matches and `(prefers-reduced-motion: reduce)` does not.

- [ ] **Step 1: Failing tests** — CursorGlow: with `pointer: fine` and no reduced motion it renders an `aria-hidden="true"` element; with reduced motion → nothing; with `pointer: coarse` → nothing.
- [ ] **Step 2:** `npm test -- src/components/ui/CursorGlow` → FAIL.
- [ ] **Step 3: Implement.** Glow: radial-gradient ~600px, accent at ≤12% opacity, behind content (`-z-10` / `z-0` with content above). Cards & experience rows: hover and `:focus-within` → `bg-surface` + 1px accent-tinted border, `transform: translateY(-2px)` (off under reduced motion). AiWork: remove bottom stretch (no `flex-grow` spacer; tech badges directly under text). OG: `node scripts/render-og.mjs` uses Playwright to screenshot a 1200×630 HTML template to `src/app/opengraph-image.png`.
- [ ] **Step 4:** `npm test && npm run lint && npm run build && npm run check:out` → PASS; view the new PNG and confirm the cyan line.
- [ ] **Step 5: Commit** `feat: cursor glow, hover/focus polish, OG accent match`

### Task 5: QA — e2e for new interactions + screenshots

**Files:** Modify `e2e/site.spec.ts`

- [ ] **Step 1: Add e2e tests** (both projects unless noted): theme toggle switches `data-theme` and survives reload; with `localStorage` blocked via `addInitScript` that throws on access, toggle still switches; Ctrl+K opens dialog, typing "experience" + Enter scrolls so `#experience` heading top is ≥ 0 and ≤ 200px; Escape closes and focus is back on the trigger; at 1280px the sidebar h1 stays visible after scrolling to `#contact` (sticky); nav link for the section in view has `aria-current="true"` after scrolling to `#projects`; mobile 360px: no horizontal scroll, and after clicking the top-bar "Experience" link the heading's top ≥ the top bar's height; axe wcag2a/wcag2aa zero violations in dark and light **with the menu open** and closed; JS disabled context (`javaScriptEnabled: false`): h1 visible, no "Open quick menu" button, nav anchors present.
- [ ] **Step 2:** `npm run build && npm run check:out && npm run e2e -- --trace off` → all PASS; fix real defects in owning components (never weaken tests).
- [ ] **Step 3:** Save review screenshots (not committed) at deviceScaleFactor 2: desktop dark/light, desktop with ⌘K open, 360px dark/light, to `.superpowers/sdd/2026-12-01-interactive-layout/screens/`.
- [ ] **Step 4: Commit** `test: e2e coverage for theme, quick menu, sticky sidebar and scroll-spy`

After this plan: resume the original plan's Task 7 (CI/CD to GitHub Pages + README) and Task 8 (final fact-check/security review), then go live only after Sainarayan approves screenshots.
