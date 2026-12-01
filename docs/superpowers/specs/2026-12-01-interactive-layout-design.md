# Interactive Split Layout — Design Addition

Date: 2026-12-01 · Extends `2026-12-01-portfolio-design.md` (all its goals,
anti-goals and content rules still apply).

## Intent

Sainarayan asked for a theme that is **interactive, minimalistic and
user-friendly**. Research (8 real portfolios viewed and scored, plus Firecrawl and
Inspo searches) ranked Brittany Chiang's portfolio highest for recruiter use
(42/50). Sainarayan approved: a Chiang-*style* layout with his own visual
identity, a dark/light toggle, a stronger first two lines, and a ⌘K quick menu.

## Approaches considered

- **A. Split layout (chosen).** Fixed left column with identity + nav; content
  scrolls on the right. Keeps contact one click away while a recruiter reads.
- B. Keep current single column + add interactions only. Less change, but contact
  links scroll away and the page reads longer.
- C. Highly interactive/3D (Bruno Simon style). Rejected: scored 18/50 — slow
  (7.1s, 8.6 MB), no visible name for seconds.

## Goals

1. **Desktop (≥1024px):** two columns. Left (sticky, full viewport height):
   name (h1), headline, the two-line pitch, availability + location badges,
   section nav with active-section highlight, ⌘K button, theme toggle, Email /
   LinkedIn / GitHub. Right: About, AI & Agentic Work, Experience, Projects,
   Skills, Education & Certifications, How this site was built, Contact.
2. **Phone/tablet (<1024px):** single column, as today; identity block on top,
   compact sticky top bar with section nav, ⌘K button and theme toggle.
3. **Stronger first two lines** (CV-sourced, Hamel-style proof up front):
   - Headline (unchanged): "AI Developer & Full-Stack Software Engineer"
   - Pitch: "Technical lead at Egtrade since February 2024. I build multi-agent
     AI workflows with LangGraph, RAG and MCP that run in production — and the
     Java, TypeScript and Python services behind them."
4. **Active-section nav (scroll-spy):** the nav item for the section in view is
   highlighted (`aria-current="true"`).
5. **Cursor glow:** a soft radial highlight following the pointer behind the
   content. Only for `(pointer: fine)` and not under `prefers-reduced-motion`.
   Purely decorative (`aria-hidden`), never reduces text contrast below AA.
6. **Hover/focus on cards and experience rows:** subtle lift/background change;
   identical treatment on keyboard focus.
7. **Theme toggle:** dark (default) / light. Initial theme = saved choice, else
   the OS preference. Saved in `localStorage` (wrapped in try/catch). A tiny
   inline script in `<head>` sets the theme before paint (no flash).
8. **⌘K quick menu** (Ctrl+K on Windows/Linux; also opened by a visible button):
   - Actions: go to each section; Copy email; Open LinkedIn; Open GitHub;
     Toggle theme.
   - Type-to-filter list, ↑/↓ to move, Enter to run, Esc to close.
   - Accessible dialog: `role="dialog"`, `aria-modal`, labelled; focus moves in
     on open and returns to the trigger on close; focus trapped while open.
   - "Copy email" shows a short "Copied" confirmation (live region).
9. **Own visual identity, not a clone:** near-black neutral canvas (not navy),
   cyan accent kept from the current build, system sans-serif stack (Inspo:
   79% of comparable sites use a grotesk sans). No copied markup, CSS or copy.

## Non-goals / anti-goals

- No new runtime dependencies (⌘K, scroll-spy, glow, toggle are hand-built).
- No animation that hides content until it runs; nothing starts at opacity 0.
- Must stay fast: no canvas/WebGL; JS added by this change stays small.
- Every existing guarantee holds: one h1, skip link, AA contrast in both themes,
  no horizontal scroll at 360px, no phone number, all copy from the CV/spec.

## Also fixed in this round (parked review minors)

- OG image accent switched to the site's cyan.
- Contact section moves inside `<main>`; footer keeps only the copyright line.
- AI & Agentic Work cards: remove the large empty space at the card bottom.

## Left to the builder

Exact spacing, colour values (within AA), icon choice (lucide-react), the glow's
size/opacity, and the component split — following the existing patterns
(`src/components/ui`, `src/components/sections`, data in `src/data`).
