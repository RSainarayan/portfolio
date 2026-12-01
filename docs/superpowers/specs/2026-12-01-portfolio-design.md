# Portfolio Website — Design

Date: 2026-12-01
Owner: Sainarayan Rajasekaran
Repo: `RSainarayan/portfolio` (existing repo; new site replaces the old one on
branch `new-portfolio`, merged to `main` after Sainarayan reviews) → live at
https://rsainarayan.github.io/portfolio

## Intent

A brand-new public portfolio site, linked from LinkedIn and SEEK, so recruiters
hiring for **AI developer, full-stack developer and backend developer** roles can
see in seconds who Sainarayan is, what he builds, and how to contact him. He is
**open to contract roles**.

The strongest differentiator is real, production agentic-AI work (LangGraph
multi-agent workflows, RAG, MCP, Claude skills, LLM search). The site leads with
that, while showing he is equally a full-stack/backend engineer.

The site itself is built with a multi-agent workflow (content, frontend, QA,
fact-check/security, deploy agents coordinated by an orchestrator), and the site
says so briefly — it is a live example of the work on his CV.

## Goals

- Recruiter gets name, headline, "open to contract roles", location, and
  contact/GitHub/LinkedIn above the fold, on a phone.
- Positioning: "AI Developer & Full-Stack Engineer" — covers AI, full-stack and
  backend roles without looking scattered.
- Fast, static, free hosting, auto-deployed by GitHub Actions on push to `main`.
- The repo itself is a credible code sample: TypeScript, tests, lint, CI.

## Non-goals

- No backend, database, CMS, blog, or contact-form service (v1).
- No live AI chatbot (possible later; needs a server and API key).
- No custom domain in v1 (can be added later).

## Anti-goals (failure even if it "works")

- **Any claim not in the CV or confirmed by Sainarayan.** No invented metrics,
  projects, clients, testimonials or numbers.
- Personal phone number or home address anywhere on the public site.
- Exposing confidential client detail beyond what the CV already states.
- Slow, heavy, or broken on mobile; inaccessible (poor contrast, no keyboard nav).

## Content source of truth

Only: the uploaded CV (`Sainarayan_Rajasekaran_CV_AI_Full_Stack.pdf`) plus these
confirmations from Sainarayan in conversation:
- Open to: **contract roles**.
- Fisher App **is** a registered Government of India software copyright
  (Reg. No. SW-16663/2023) — keep it.
- All work experience is shown as **Egtrade, from Feb 2024** (not "Digital Power Links").

Content from the old portfolio repo is NOT reused unless it is also in the CV or
confirmed above (e.g. the "Accenture Hackathon 2022" item is dropped).

## Sections (single page, in order)

1. **Hero** — Name; headline "AI Developer & Full-Stack Software Engineer";
   sub-line "Agentic AI · Java · TypeScript · Python · Cloud"; badges
   "Melbourne, VIC · Open to relocation" and "Open to contract roles";
   buttons: Email, LinkedIn, GitHub, (Download CV — see open item). Photo or
   initials monogram.
2. **About** — 3–4 sentences adapted from the CV summary (tech lead since Feb 2024,
   requirements → production, agentic AI in production, CEH security focus).
3. **AI & Agentic work** (featured) — cards from the CV's Egtrade AI bullets:
   LLM-powered search for the Local Shipment Delivery Scheduler; AI agents with
   LangChain/LangGraph, RAG and MCP; Claude-skills automation fixing erroring Amazon
   Marketplace listings with human approval steps and agent permission limits.
   Marked as professional work (no code links).
4. **Experience** — Egtrade, Feb 2024 – Present, one entry with two stints
   (Software Engineer (Part-Time), Melbourne, Jul 2025 – Present; Offshore
   Contractor, India, Feb 2024 – Apr 2025), technical lead. Bullets from the CV.
5. **Projects** — Fisher App (featured: 1st Place Smart India Hackathon 2023,
   Govt of India software copyright SW-16663/2023, GitHub link); Redback Operations
   (Deployment Team Lead, Garmin smartwatch data); this portfolio (how it was built).
6. **Skills** — grouped exactly as the CV: Agentic AI, AI dev tools, Back end,
   Front end, Cloud & DevOps, Databases, Testing & security.
7. **Education & Certifications** — Master of IT (Professional), Cybersecurity,
   Deakin, Jul 2025 – Feb 2027 (expected), Distinction average; B.E. CSE, Sri
   Ramakrishna Engineering College, 2020–2024, CGPA 8.0/10; CEH (EC-Council,
   renewal in progress); 1st Place SIH 2023.
8. **How this site was built** — short note on the multi-agent workflow.
9. **Contact / footer** — email (mailto), LinkedIn, GitHub. No phone.

## Approaches considered

- **A. Next.js + TypeScript + Tailwind, static export, GitHub Pages — CHOSEN.**
  Matches CV stack, so the repo doubles as a code sample; clean
  `rsainarayan.github.io` URL; free; GitHub Actions CI/CD. Trade-off: no server,
  so no contact form (email button instead).
- B. Same on Vercel — easier server features later, but needs Sainarayan to
  connect Vercel and gives a `*.vercel.app` URL.
- C. Plain HTML/CSS — simplest, but shows recruiters little.

## Decided how

- Next.js (App Router) with `output: "export"`, TypeScript, Tailwind CSS.
- Content in typed data files (`src/data/*.ts`), components read from them.
- Tests: Vitest + Testing Library for components/data; Playwright smoke test of
  the built site (mobile + desktop viewport).
- GitHub Actions: lint → test → build → deploy to GitHub Pages on push to `main`.
- Build process: multi-agent (orchestrator + content, frontend, QA,
  fact-check/security, deploy agents).

## Builder's calls (marked as Claude's proposals)

- Visual style: dark-first, clean "developer" aesthetic with one accent colour,
  light-mode support, subtle motion respecting `prefers-reduced-motion`.
- SEO/share: page title, meta description, Open Graph image so the LinkedIn
  link preview looks good; `robots.txt`/sitemap.
- Photo: initials monogram until Sainarayan supplies a photo; then crop, colour
  correct, compress (no face/body alteration).
- Accessibility target: WCAG 2.1 AA contrast, keyboard navigable, semantic HTML.

- Email: show `shivank2002@gmail.com` (already public on the CV) as a mailto
  button; address assembled in the browser to reduce scraper harvesting.
- Experience bullets: use the CV wording, including named integrations
  (Shopify, Kmart/Mirakl, AusPost eParcel, etc.) — the CV is already public.
- "Multi-agent workflow": how the work is done (orchestrator + subagents). The
  repo holds this spec and the implementation plan; the site note describes the
  roles truthfully and does not claim any runtime AI on the site.
- Fisher App link: `github.com/RSainarayan/Fishermanapp` exists but `git
  ls-remote` returns no branches (appears empty) as of 2026-12-01 → no code link
  shown unless Sainarayan confirms otherwise.

## Repo & deployment

- Sainarayan chose to build in the existing `RSainarayan/portfolio` repo instead
  of a new `RSainarayan.github.io` repo. The old site's files are replaced; its
  history stays in git.
- Work happens on branch `new-portfolio`; nothing reaches `main` until he approves.
- GitHub Pages serves a project repo under `/portfolio`, so the Next.js build sets
  `basePath`/`assetPrefix` from an env var that only the Pages workflow sets
  (a Vercel or local build keeps working at `/`).
- GitHub Pages source must be set to "GitHub Actions" (Settings → Pages) —
  Sainarayan does this if Claude's session cannot.

## Defaults applied (Sainarayan did not answer; easy to change)

- No Download CV button (the uploaded CV contains the mobile number).
- Fisher App shown without a code link (its repo appears empty).
