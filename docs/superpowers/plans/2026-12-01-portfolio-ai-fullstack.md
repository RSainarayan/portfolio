# Portfolio (AI / Full-Stack) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the old site in `RSainarayan/portfolio` with a new single-page, recruiter-focused portfolio positioning Sainarayan as an AI Developer & Full-Stack Software Engineer open to contract roles, deployed to GitHub Pages at https://rsainarayan.github.io/portfolio.

**Architecture:** Next.js App Router with `output: "export"` (pure static HTML). All copy lives in typed data modules under `src/data/`; section components under `src/components/sections/` only render data. GitHub Actions builds with `PAGES_BASE_PATH=/portfolio` and deploys `out/` to Pages.

**Tech Stack:** Next.js 15, React 19, TypeScript, Tailwind CSS v4, lucide-react, Vitest + Testing Library, Playwright + @axe-core/playwright, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-01-portfolio-design.md`

## Global Constraints

- Every fact on the site comes from the CV or the spec's confirmations. No invented metrics, clients, projects, testimonials, links.
- Never render the CV phone number (in any format) or any street address. No Download CV button. No Fisher App code link.
- Experience shown as Egtrade, Feb 2024 – Present. "Open to contract roles". "Melbourne, VIC · Open to relocation".
- CEH shown as "renewal in progress"; Master's as "Jul 2025 – Feb 2027 (expected)".
- Site URL constant: `https://rsainarayan.github.io/portfolio`.
- `basePath` comes only from env `PAGES_BASE_PATH` (unset → `""`), so local/Vercel builds serve at `/`.
- No `next/font/google` (build must not need Google Fonts); use a system font stack.
- No new runtime dependencies beyond next, react, react-dom, lucide-react. Remove framer-motion.
- Motion is CSS-only and disabled under `prefers-reduced-motion: reduce`.
- WCAG 2.1 AA: semantic landmarks, one `h1`, visible focus, contrast ≥ 4.5:1, works at 360px wide with no horizontal scroll.
- Dark-first theme with light theme via `prefers-color-scheme: light`; one accent colour.

## Review Focus

1. Built site under `/portfolio` basePath: CSS/JS/OG image 404 because an asset path is hard-coded with a leading `/` → Task 6 Playwright test asserts no failed requests when served under `/portfolio`.
2. Phone number leaking via a future copy edit or the old `public/` files → Task 2 data test + Task 6 built-output scan.
3. Phone width 360px: long tech badges / email overflow causing horizontal scroll → Task 6 asserts `scrollWidth <= clientWidth` at 360px.
4. JavaScript disabled / email obfuscation: recruiter still needs a way to reach him → Task 3 `EmailLink` renders LinkedIn fallback text in `<noscript>`; test asserts the assembled `mailto:`.
5. Keyboard-only recruiter: skip link and nav anchors reachable, focus visible → Task 6 axe scan + skip-link test in Task 3.

---

## File Structure

```
next.config.ts                       # static export + env basePath
src/app/layout.tsx                   # html shell, metadata, skip link
src/app/page.tsx                     # composes sections in spec order
src/app/globals.css                  # tokens (dark + light), base styles
src/app/opengraph-image.tsx          # build-time OG image (static)
src/app/robots.ts, src/app/sitemap.ts
src/lib/site.ts                      # SITE_URL, BASE_PATH helpers, navItems
src/data/profile.ts                  # name, headline, badges, about, links
src/data/experience.ts               # Egtrade entry
src/data/aiWork.ts                   # featured AI cards
src/data/projects.ts                 # Fisher, Redback, this site
src/data/skills.ts                   # CV skill groups
src/data/education.ts                # degrees, certifications, awards
src/data/content.test.ts             # fact + privacy assertions over all data
src/components/ui/{Section,Badge,Card,EmailLink,Nav}.tsx (+ tests)
src/components/sections/{Hero,About,AiWork,Experience,Projects,Skills,Education,BuiltWith,Footer}.tsx (+ tests)
e2e/site.spec.ts, playwright.config.ts
.github/workflows/deploy.yml
README.md
```

---

### Task 1: Clean slate + static-export scaffold

**Files:**
- Delete: `src/components/**`, `src/data/**`, `src/lib/**`, `src/app/page.test.tsx`, `public/avatar.jpg`, `docs/superpowers/specs/2026-08-13-portfolio-rebuild-design.md`, `docs/superpowers/plans/2026-08-13-portfolio-nextjs-rebuild.md`
- Modify: `package.json` (remove `framer-motion`; add devDeps `@playwright/test`, `@axe-core/playwright`, `serve`; add scripts `"e2e": "playwright test"`), `next.config.ts`, `src/app/layout.tsx`, `src/app/globals.css`
- Create: `src/lib/site.ts`, `src/lib/site.test.ts`, minimal `src/app/page.tsx`

**Interfaces:**
- Produces: `SITE_URL: string` (`"https://rsainarayan.github.io/portfolio"`), `withBase(path: string): string` (prefixes `process.env.NEXT_PUBLIC_BASE_PATH ?? ""`), `navItems: {id: string; label: string}[]` = about, ai-work, experience, projects, skills, education, contact.
- Produces CSS tokens: `--color-canvas`, `--color-surface`, `--color-ink`, `--color-ink-muted`, `--color-accent`, `--color-line` usable as Tailwind `bg-canvas`, `text-ink`, etc.

- [ ] **Step 1: Write failing test** `src/lib/site.test.ts`: `SITE_URL === "https://rsainarayan.github.io/portfolio"`; `withBase("/og.png")` returns `"/og.png"` when env unset and `"/portfolio/og.png"` when `NEXT_PUBLIC_BASE_PATH="/portfolio"` (use `vi.stubEnv` + dynamic import); `navItems.map(n => n.id)` equals the list above.
- [ ] **Step 2:** `npm test -- src/lib` → FAIL (module missing).
- [ ] **Step 3:** Implement `src/lib/site.ts`. `next.config.ts`: `output: "export"`, `basePath` and `assetPrefix` = `process.env.PAGES_BASE_PATH || undefined`, `env: { NEXT_PUBLIC_BASE_PATH: process.env.PAGES_BASE_PATH ?? "" }`, `images: { unoptimized: true }`, `trailingSlash: true`. Layout: system font stack, `lang="en-AU"`, skip link `<a href="#main">Skip to content</a>` (visible on focus), placeholder metadata. globals.css: dark tokens default, light tokens in `@media (prefers-color-scheme: light)`; accent must pass 4.5:1 on canvas in both themes; reduced-motion block kept. page.tsx: `<main id="main"><h1>Sainarayan Rajasekaran</h1></main>`.
- [ ] **Step 4:** `npm install && npm test && npm run lint && npm run build` → all pass, `out/index.html` exists.
- [ ] **Step 5: Commit** `chore: clean slate and static-export scaffold for new portfolio`

### Task 2: Content data (content agent)

**Files:** Create `src/data/{profile,experience,aiWork,projects,skills,education}.ts`, `src/data/content.test.ts`

**Interfaces (Produces):**
```ts
// profile.ts
export const profile: {
  name: string; headline: string; stack: string; location: string;
  availability: string; about: string[];
  email: { user: string; domain: string };   // assembled client-side
  links: { linkedin: string; github: string };
};
// experience.ts
export interface Stint { title: string; place: string; period: string }
export interface Job { company: string; period: string; role: string; stints: Stint[]; bullets: string[] }
export const experience: Job[];
// aiWork.ts
export interface AiItem { title: string; summary: string; tech: string[] }
export const aiWork: AiItem[];
// projects.ts
export interface Project { slug: string; title: string; summary: string; tech: string[]; highlights?: string[]; href?: string }
export const projects: Project[];
// skills.ts
export interface SkillGroup { name: string; items: string[] }
export const skills: SkillGroup[];
// education.ts
export interface Credential { title: string; org: string; period?: string; detail?: string }
export const degrees: Credential[]; export const certifications: Credential[]; export const awards: Credential[];
```

Exact copy (spec-fixed; from CV):
- `profile.name` "Sainarayan Rajasekaran"; `headline` "AI Developer & Full-Stack Software Engineer"; `stack` "Agentic AI · Java · TypeScript · Python · Cloud"; `location` "Melbourne, VIC · Open to relocation"; `availability` "Open to contract roles"; links `https://www.linkedin.com/in/sainarayan-r`, `https://github.com/RSainarayan`; email user `shivank2002`, domain `gmail.com`.
- `profile.about` (3 paragraphs):
  1. "Technical lead at Egtrade since February 2024, taking solutions from client requirements and design through to production support."
  2. "I build AI agents and multi-agent workflows with LangChain and LangGraph, RAG solutions, MCP servers and clients, and LLM-powered applications running in production — alongside Java Spring Boot, TypeScript/Node.js and Python services with React, Vue and Angular front ends, and REST and GraphQL APIs on AWS and Azure."
  3. "I use AI coding agents every day and review AI-generated code critically, with a strong security focus as a Certified Ethical Hacker (CEH)."
- `experience[0]`: company "Egtrade", period "Feb 2024 – Present", role "Technical Lead · Software Engineer"; stints: {"Software Engineer (Part-Time)","Melbourne","Jul 2025 – Present"}, {"Offshore Contractor","India","Feb 2024 – Apr 2025"}; bullets = the 7 CV Egtrade bullets verbatim (CV wording, en-dashes allowed).
- `aiWork` (3): "LLM-powered search engine" (for the Local Shipment Delivery Scheduler); "AI agents with LangChain & LangGraph" (RAG and MCP); "Claude-skills listing automation" (diagnoses and fixes erroring Amazon Marketplace listings, with human approval steps and agent permission limits). Each summary ends with nothing beyond CV facts.
- `projects`: fisher-app ("Fisher App", real-time GPS coastal safety app; highlights "1st Place, Smart India Hackathon 2023 (Government of India)", "Government of India registered software copyright (Reg. No. SW-16663/2023)"; no href); redback ("Redback Operations", "Deployment Team Lead for a team project working with Garmin smartwatch data."; no href); portfolio ("This portfolio", "Typed, tested Next.js site built with a multi-agent AI workflow and deployed by GitHub Actions.", tech Next.js, TypeScript, Tailwind CSS, Vitest, Playwright; href `https://github.com/RSainarayan/portfolio`).
- `skills`: 7 groups named exactly "Agentic AI", "AI dev tools", "Back end", "Front end", "Cloud and DevOps", "Databases", "Testing and security", items split from the CV lines (keep parenthetical detail, e.g. "AWS (ECS, EC2, Lambda, S3, SQS, EventBridge, Route 53)").
- `degrees`: Master of IT (Professional), Cybersecurity · Deakin University · "Jul 2025 – Feb 2027 (expected)" · "Distinction average"; Bachelor of Engineering, Computer Science and Engineering · Sri Ramakrishna Engineering College, India · "2020 – 2024" · "CGPA 8.0/10". `certifications`: Certified Ethical Hacker (CEH) · EC-Council · detail "Renewal in progress". `awards`: 1st Place, Smart India Hackathon 2023 · Government of India · "Fisher App, a real-time GPS coastal safety app".

- [ ] **Step 1: Write failing test** `content.test.ts`: (a) `JSON.stringify` of every export matches none of the patterns in the private privacy blocklist (the CV phone number and the names of items the owner asked to exclude; see `scripts/privacy-blocklist.mjs`); (b) `profile.availability === "Open to contract roles"`; (c) `experience[0].company === "Egtrade"` and `period` starts with `"Feb 2024"`; (d) fisher-app highlights include `"SW-16663/2023"` and `href` undefined; (e) skills group names equal the 7 above in order; (f) certifications[0].detail === "Renewal in progress"; (g) degrees[0].period contains "(expected)".
- [ ] **Step 2:** `npm test -- src/data` → FAIL.
- [ ] **Step 3:** Implement the six data files with the copy above.
- [ ] **Step 4:** `npm test -- src/data` → PASS.
- [ ] **Step 5: Commit** `feat: add CV-sourced content data with privacy guards`

### Task 3: UI primitives, Nav, Hero, About

**Files:** Create `src/components/ui/{Section,Badge,Card,EmailLink,Nav}.tsx`, `src/components/sections/{Hero,About}.tsx`, tests beside each.

**Interfaces:**
- Consumes: `profile`, `navItems`, `withBase`.
- Produces: `Section({id, title, children})` → `<section id aria-labelledby>` with `h2`; `Badge({children})`; `Card({title, children, footer?})` with `h3`; `EmailLink({className?, children})` client component; `Nav()`; `Hero()`; `About()`.

- [ ] **Step 1: Failing tests:** `EmailLink` after mount has `href="mailto:shivank2002@gmail.com"` and its server-rendered HTML (`renderToString`) does NOT contain `shivank2002@gmail.com`; contains `<noscript>` linking to LinkedIn. `Hero` renders exactly one `h1` "Sainarayan Rajasekaran", text "AI Developer & Full-Stack Software Engineer", "Open to contract roles", "Melbourne, VIC · Open to relocation", links named LinkedIn (href linkedin URL), GitHub (href github URL), and an Email link; no element text contains the CV phone number. `Nav` renders one link per `navItems` with `href="#<id>"`. `About` renders the three paragraphs. `Section` heading is referenced by `aria-labelledby`.
- [ ] **Step 2:** `npm test -- src/components` → FAIL.
- [ ] **Step 3:** Implement. Hero: initials monogram "SR" (decorative, `aria-hidden`), badges, buttons (lucide icons `Mail`, `Linkedin`, `Github` with text labels). Nav: sticky, horizontally scrollable on mobile without causing page overflow. External links `target="_blank" rel="noopener noreferrer"`.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5: Commit** `feat: add hero, about, nav and UI primitives`

### Task 4: Remaining sections + page composition

**Files:** Create `src/components/sections/{AiWork,Experience,Projects,Skills,Education,BuiltWith,Footer}.tsx` + tests; modify `src/app/page.tsx`, its test `src/app/page.test.tsx`.

**Interfaces:** Consumes Task 2 data and Task 3 primitives. Section ids = `navItems` ids (`BuiltWith` uses id `built-with`, Footer uses `contact`).

- [ ] **Step 1: Failing tests:** each section renders every item of its data (titles/bullets); `Experience` shows both stints and "Feb 2024 – Present"; `Projects` fisher card shows both highlights and has no link, portfolio card links to the repo; `Education` shows "Renewal in progress" and "(expected)"; `BuiltWith` text names the five roles "Content", "Frontend", "QA", "Fact-check and security", "Deploy" and says the site itself runs no AI; `Footer` has Email, LinkedIn, GitHub and © current year; `page.test.tsx`: section ids appear in order about, ai-work, experience, projects, skills, education, built-with, contact.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implement. BuiltWith copy: "This site was planned and built with a multi-agent AI workflow: an orchestrator coordinated separate agents for content (written only from my CV), frontend, QA (tests, accessibility, mobile checks), fact-check and security review, and deployment through GitHub Actions. The site itself is static and runs no AI." AiWork cards labelled "Professional work at Egtrade" (no code links).
- [ ] **Step 4:** `npm test && npm run lint && npm run build` → PASS.
- [ ] **Step 5: Commit** `feat: add remaining sections and compose page`

### Task 5: Metadata, OG image, robots, sitemap

**Files:** Modify `src/app/layout.tsx`; create `src/app/opengraph-image.tsx`, `src/app/robots.ts`, `src/app/sitemap.ts`, `src/app/metadata.test.ts`.

- [ ] **Step 1: Failing test:** exported `metadata` has `title` "Sainarayan Rajasekaran — AI Developer & Full-Stack Software Engineer", description mentions "contract roles", `metadataBase` = `new URL(SITE_URL)`, `openGraph.url` = SITE_URL; `robots()` allows all with sitemap `${SITE_URL}/sitemap.xml`; `sitemap()` returns one entry with url `${SITE_URL}/`.
- [ ] **Step 2:** FAIL. **Step 3:** Implement; each route file exports `dynamic = "force-static"`. OG image 1200×630, name + headline + "Open to contract roles", system font, no external fetch.
- [ ] **Step 4:** `npm test && npm run build` → PASS; `out/opengraph-image*`, `out/robots.txt`, `out/sitemap.xml` exist.
- [ ] **Step 5: Commit** `feat: add SEO metadata, Open Graph image, robots and sitemap`

### Task 6: QA — Playwright, accessibility, built-output privacy scan (QA agent)

**Files:** Create `playwright.config.ts`, `e2e/site.spec.ts`, `scripts/check-out.mjs`; modify `package.json` scripts (`"check:out": "node scripts/check-out.mjs"`).

- [ ] **Step 1: Write tests.** Playwright `webServer`: `PAGES_BASE_PATH=/portfolio npm run build && mkdir -p .e2e/portfolio && cp -r out/. .e2e/portfolio && npx serve .e2e -l 4173`; baseURL `http://localhost:4173/portfolio/`. Projects: chromium desktop 1280×800, and 360×740. Tests: page loads with zero failed requests / no 4xx responses; `h1` visible; at 360px `document.documentElement.scrollWidth <= clientWidth`; Tab first focuses "Skip to content"; every nav link scrolls to an existing section id; Email link href is `mailto:shivank2002@gmail.com`; `AxeBuilder` with tags wcag2a, wcag2aa reports zero violations in both themes (`colorScheme: "dark"` and `"light"`). `check-out.mjs`: recursively read `out/` text files, exit 1 if any matches the private privacy blocklist (the CV phone number).
- [ ] **Step 2:** `npm run e2e -- --trace off` → expect failures only where real issues exist; fix in the owning component.
- [ ] **Step 3:** `npm run build && npm run check:out && npm run e2e -- --trace off` → all PASS. Add `.e2e/`, `test-results/`, `playwright-report/` to `.gitignore`.
- [ ] **Step 4: Commit** `test: add e2e, accessibility and privacy checks`

### Task 7: CI/CD to GitHub Pages + README (deploy agent)

**Files:** Create `.github/workflows/deploy.yml`; rewrite `README.md`.

- [ ] **Step 1:** Workflow: on push to `main` + `workflow_dispatch` (and on `pull_request` run checks only). Permissions `contents: read, pages: write, id-token: write`; concurrency group `pages`. Job `build`: checkout, setup-node 22 with npm cache, `npm ci`, `npm run lint`, `npm test`, `npx playwright install --with-deps chromium`, `npm run e2e -- --trace off`, `PAGES_BASE_PATH=/portfolio npm run build`, `npm run check:out`, `touch out/.nojekyll`, `actions/upload-pages-artifact` (path `out`). Job `deploy` (needs build, only on `main`): `actions/deploy-pages`, environment `github-pages`.
- [ ] **Step 2:** README: what it is, live URL, local dev/test commands, where content lives (`src/data/`), one-time setup "Settings → Pages → Source: GitHub Actions", how it was built.
- [ ] **Step 3:** Validate YAML parses (`node -e "require('yaml')"` not available → `python3 -c "import yaml,sys;yaml.safe_load(open('.github/workflows/deploy.yml'))"`); full local run `npm run lint && npm test && npm run build && npm run check:out` → PASS.
- [ ] **Step 4: Commit** `ci: deploy to GitHub Pages via Actions; update README`

### Task 8: Fact-check & security review (reviewer agent), push branch

- [ ] **Step 1:** Fresh reviewer compares every rendered string in `out/index.html` against the CV text and spec confirmations; lists any claim without a source. Fix or remove each.
- [ ] **Step 2:** Security pass: no secrets, external links have `rel="noopener noreferrer"`, no third-party scripts, no phone/address.
- [ ] **Step 3:** Screenshots (desktop + 360px, dark + light) for Sainarayan to review.
- [ ] **Step 4:** `git push -u origin new-portfolio`. Merge to `main` only after Sainarayan approves.
