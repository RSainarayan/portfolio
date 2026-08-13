# Portfolio Rebuild — Design Spec

Date: 2026-08-13
Owner: Sainarayan Rajasekaran

## Goal

Replace the existing Create React App portfolio (in this repo) with a new Next.js
portfolio site reflecting Sainarayan's current professional profile — a software
engineer with 2+ years of commercial experience, currently completing a Master's
in Cybersecurity, open to internship/vacationer/graduate roles from 2027. The site
should be visually striking, interactive, recruiter-friendly, and deployed for
free on Vercel.

## Content sourcing

Sourced from a LinkedIn profile PDF export (`Profile.pdf`) and the public GitHub
account (`github.com/RSainarayan`). The old CRA portfolio content (college-era
profile, academic mini-projects) is retired in favor of this current profile.

**Privacy decision**: the LinkedIn export includes a home street address and
personal phone number. Neither will appear on the public site. Location is
shown at city/region granularity only ("Melbourne, Australia"). Contact is via
email, LinkedIn, and GitHub only. No map embed (the old site had one; dropped
as unnecessary and a privacy consideration).

## Content plan

- **Hero**: Name, rotating role tagline (e.g. "Software Engineer" / "Cybersecurity
  Enthusiast" / "Full-Stack Developer"), one-line summary, CTA buttons (View
  Projects, Contact Me), placeholder avatar (`avatar.JPG` from the old repo,
  swapped later), scroll indicator.
- **About**: Summary paragraph adapted from the LinkedIn summary — CEH certified,
  full-stack engineer, Master of IT (Cybersecurity) at Deakin University, uses
  AI-assisted dev tools, SIH 2023 national hackathon winner. Quick-fact badges:
  location, education status, "open to internships from Sep 2026" badge.
- **Experience** (reverse-chronological timeline):
  - Egtrade — Software Engineer, Jul 2025–Present, Melbourne. Bullets on full-stack
    delivery (React + Spring Boot), AWS infra governance (EC2/S3/RDS), CI/CD and
    release governance, vulnerability remediation, stakeholder communication.
  - Digital Power Links — Junior Software Engineer, Feb 2024–Apr 2025, Coimbatore
    (offshore contractor to Egtrade). Bullets on SaaS-style React UI, Spring Boot
    REST APIs with auth/validation, MySQL/MongoDB schema design, AWS deployment,
    Agile ceremonies.
- **Skills** (grouped grid):
  - Languages & Frameworks: React, Next.js, TypeScript, Node.js, Java, Spring Boot
  - Cloud & DevOps: AWS (EC2, S3, RDS, CodeDeploy), CI/CD, Docker
  - Security: Certified Ethical Hacker (CEH), Information Security Engineering,
    NMap, Burp Suite, Wireshark
  - Databases: MySQL, MongoDB, Database Integrity
- **Projects**:
  - **Fisher App** (flagship, featured card): real-time GPS coastal safety
    platform (Node.js + Flutter). 1st place, Smart India Hackathon 2023
    (Government of India). Registered Government of India software copyright
    (Reg. No. SW-16663/2023). Award badge shown on card.
  - **ClockInClockOut**: full-stack employee work-tracking system (TypeScript),
    current active project.
  - **Wareniex**: smart warehouse stock automation application (from
    `SIT725-2025-Wareniex` repo).
  - A DevOps-focused repo (Dockerization/DevSecOps pipeline work) to represent
    cloud/security skills in a project context.
  - Each card: description, tech-stack tags, GitHub link, hover interaction.
- **Education**:
  - Deakin University — Master of IT (Professional), Cybersecurity Specialization,
    Jul 2025–Feb 2027 (in progress).
  - Sri Ramakrishna Engineering College — Bachelor of Engineering, Computer
    Engineering, 2020–2024.
- **Achievements**: 1st Place, Smart India Hackathon 2023; Top 20 Finalist,
  Accenture Hackathon 2022; Certified Ethical Hacker (CEH).
- **Contact**: email (shivank2002@gmail.com), LinkedIn, GitHub. Contact form
  submits via [Formspree](https://formspree.io) free tier (static `<form>`
  action, no backend code) — the form ships wired to a placeholder Formspree
  endpoint documented in the implementation plan; Sainarayan swaps in his own
  Formspree form ID (free account, one-time signup) after deploy.
- **Footer**: social links, copyright.

**Deferred**: resume PDF download button — omitted until a recruiter-formatted
resume is provided (LinkedIn PDF export is not used as a substitute since it's
not resume-formatted). Adding it later is a small, isolated change.

## Tech stack

- Next.js 15 (App Router), TypeScript
- Tailwind CSS v4
- Framer Motion — scroll-reveal transitions, hover micro-interactions, hero
  entrance animation
- lucide-react — icons
- next/font — a geometric sans for headings/body, a monospace accent font for
  section labels, skill tags, and project tech chips
- No backend/database — fully static site, content authored as local TS/JSON
  data modules (e.g. `src/data/experience.ts`, `src/data/projects.ts`) consumed
  by section components. Easy to edit without touching component code.

## Visual design system

Dark-mode tech aesthetic:
- Near-black background (`#0a0a0f`-ish), single accent color (cyan or emerald)
  used sparingly — links, button fills, glowing card border on hover.
- Monospace touches on section eyebrow labels, skill tags, project tech-stack
  chips — signals technical identity without being gimmicky.
- Sticky top nav with active-section highlighting (scroll-spy), hamburger menu
  on mobile.
- Hero: typing/rotating-role animation, subtle animated background (e.g. faint
  moving grid or gradient blobs — kept tasteful, not distracting).
- Scroll-triggered fade/slide-up reveals per section (Framer Motion
  `whileInView`).
- Project/experience cards: hover-glow border, slight lift/scale on hover.
- Fully responsive: mobile-first layout, single-column stacking on small
  screens.

## Site structure

Single page (`app/page.tsx`), anchor-nav sections in order: Hero → About →
Experience → Skills → Projects → Education/Achievements → Contact → Footer.
Component per section under `src/components/sections/`, shared UI primitives
(section wrapper, badge, card, nav) under `src/components/ui/`.

## Deployment

- Replace the existing CRA app in this repo (`github.com/RSainarayan/portfolio`)
  with the new Next.js project — old code removed, git history preserved (no
  new repo).
- Push to `main`, connect the repo to Vercel's free tier for automatic
  deploy-on-push. Vercel account connection/authorization is done by the repo
  owner (Claude cannot perform OAuth sign-in); implementation will conclude
  with step-by-step instructions for that connection.

## Testing / verification

- `npm run build` to confirm a clean production build.
- Local dev server checked in-browser (desktop + mobile viewport) for layout,
  responsiveness, and interaction correctness (nav scroll-spy, hover states,
  animations, contact form).
- Manual accessibility sanity check: color contrast against the dark
  background, keyboard nav for the top nav and form.

## Out of scope

- Blog/CMS functionality
- Multi-page routing (single-page site only)
- Resume download (deferred — see above)
- Backend/API routes (fully static)
