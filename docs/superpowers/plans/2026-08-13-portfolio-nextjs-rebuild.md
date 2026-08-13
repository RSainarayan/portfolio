# Portfolio Next.js Rebuild Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the old Create React App portfolio in this repo with a new Next.js portfolio site presenting Sainarayan Rajasekaran's current profile (software engineer, CEH-certified, Deakin Master's, open to internships from 2026), styled with a dark-mode tech aesthetic, and ready to deploy for free on Vercel.

**Architecture:** A single-page Next.js 15 App Router site. All copy lives in typed data modules under `src/data/`, consumed by section components under `src/components/sections/`, built from shared UI primitives under `src/components/ui/`. No backend — the contact form posts to a static Formspree endpoint. Styling is Tailwind CSS v4 (CSS-first `@theme` config, no `tailwind.config.js`) plus Framer Motion for scroll-reveal and hover micro-interactions.

**Tech Stack:** Next.js 15 (App Router, TypeScript), Tailwind CSS v4, Framer Motion, lucide-react, Vitest + React Testing Library for component/data tests.

## Global Constraints

- No phone number or street address anywhere in site content or data — location is shown at city/region granularity only ("Melbourne, Australia"). (Spec: Privacy decision)
- Contact methods are limited to email, LinkedIn, and GitHub. (Spec: Content plan → Contact)
- Single accent color (cyan, `#22d3ee`) on a near-black background (`#0a0a0f`) — no other saturated colors in the UI. (Spec: Visual design system)
- Fully static site — no backend/API routes, no database. Contact form submits via Formspree free tier. (Spec: Tech stack, Out of scope)
- Resume download button is out of scope for this plan — do not add one. (Spec: Deferred)
- Single-page site with anchor-nav sections only — no additional routes. (Spec: Out of scope)
- Dependency versions in this plan use `^` ranges pinned to the major version confirmed in the spec (Next.js 15, React 19, Tailwind v4, Framer Motion 11, Vitest 2) — run `npm install` to resolve current minor/patch releases within those majors.

---

## Task 1: Project scaffold — Next.js, TypeScript, Tailwind v4, Vitest, dark theme

**Files:**
- Delete: `src/`, `public/`, `build/`, `tailwind.config.js`, `package.json`, `package-lock.json`
- Create: `package.json`, `tsconfig.json`, `next.config.ts`, `postcss.config.mjs`, `eslint.config.mjs`, `.gitignore`, `vitest.config.ts`, `vitest.setup.ts`, `src/app/layout.tsx`, `src/app/page.tsx`, `src/app/globals.css`, `public/avatar.jpg`

**Interfaces:**
- Produces: Tailwind theme tokens available as utility classes `bg-canvas`, `bg-surface`, `text-ink`, `text-ink-muted`, `text-accent`/`bg-accent`/`border-accent`, `border-line`; font utilities via CSS vars `--font-space-grotesk` and `--font-jetbrains-mono` applied on `<html>`; path alias `@/*` → `./src/*`; Vitest configured with `jsdom` environment, `passWithNoTests: true`, and a global `IntersectionObserver` mock (needed by every later task using `whileInView` or scroll-spy).

- [ ] **Step 1: Preserve the old avatar image before deleting the CRA source tree**

```bash
cd "/w/Github/portfolio"
cp "src/assests/avatar.JPG" "avatar-temp.jpg"
```

- [ ] **Step 2: Remove the old Create React App files**

```bash
cd "/w/Github/portfolio"
rm -rf src public build tailwind.config.js package.json package-lock.json
```

- [ ] **Step 3: Write `package.json`**

```json
{
  "name": "portfolio",
  "version": "0.1.0",
  "private": true,
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "start": "next start",
    "lint": "eslint .",
    "test": "vitest run"
  },
  "dependencies": {
    "next": "^15.0.0",
    "react": "^19.0.0",
    "react-dom": "^19.0.0",
    "framer-motion": "^11.0.0",
    "lucide-react": "^0.460.0"
  },
  "devDependencies": {
    "typescript": "^5.6.0",
    "@types/node": "^22.0.0",
    "@types/react": "^19.0.0",
    "@types/react-dom": "^19.0.0",
    "tailwindcss": "^4.0.0",
    "@tailwindcss/postcss": "^4.0.0",
    "postcss": "^8.4.0",
    "eslint": "^9.0.0",
    "eslint-config-next": "^15.0.0",
    "@eslint/eslintrc": "^3.1.0",
    "vitest": "^2.1.0",
    "@vitejs/plugin-react": "^4.3.0",
    "jsdom": "^25.0.0",
    "@testing-library/react": "^16.0.0",
    "@testing-library/jest-dom": "^6.6.0",
    "@testing-library/user-event": "^14.5.0"
  }
}
```

- [ ] **Step 4: Write `tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ES2017",
    "lib": ["dom", "dom.iterable", "esnext"],
    "allowJs": true,
    "skipLibCheck": true,
    "strict": true,
    "noEmit": true,
    "esModuleInterop": true,
    "module": "esnext",
    "moduleResolution": "bundler",
    "resolveJsonModule": true,
    "isolatedModules": true,
    "jsx": "preserve",
    "incremental": true,
    "plugins": [{ "name": "next" }],
    "paths": {
      "@/*": ["./src/*"]
    }
  },
  "include": ["next-env.d.ts", "**/*.ts", "**/*.tsx", ".next/types/**/*.ts"],
  "exclude": ["node_modules"]
}
```

- [ ] **Step 5: Write `next.config.ts`**

```ts
import type { NextConfig } from "next";

const nextConfig: NextConfig = {};

export default nextConfig;
```

- [ ] **Step 6: Write `postcss.config.mjs`**

```js
const config = {
  plugins: {
    "@tailwindcss/postcss": {},
  },
};

export default config;
```

- [ ] **Step 7: Write `eslint.config.mjs`**

```js
import { FlatCompat } from "@eslint/eslintrc";

const compat = new FlatCompat({
  baseDirectory: import.meta.dirname,
});

const eslintConfig = [...compat.extends("next/core-web-vitals", "next/typescript")];

export default eslintConfig;
```

- [ ] **Step 8: Write `.gitignore`**

```
# dependencies
/node_modules

# testing
/coverage

# next.js
/.next/
/out/

# production
/build

# misc
.DS_Store
*.pem

# worktrees
.worktrees/

# debug
npm-debug.log*
yarn-debug.log*
yarn-error.log*

# local env files
.env*.local

# vercel
.vercel

# typescript
*.tsbuildinfo
next-env.d.ts
```

- [ ] **Step 9: Write `vitest.config.ts`**

```ts
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "path";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    setupFiles: ["./vitest.setup.ts"],
    globals: true,
    passWithNoTests: true,
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
```

- [ ] **Step 10: Write `vitest.setup.ts`**

```ts
import "@testing-library/jest-dom/vitest";

class MockIntersectionObserver {
  readonly root: Element | null = null;
  readonly rootMargin: string = "";
  readonly thresholds: ReadonlyArray<number> = [];
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}

Object.defineProperty(window, "IntersectionObserver", {
  writable: true,
  configurable: true,
  value: MockIntersectionObserver,
});

Object.defineProperty(global, "IntersectionObserver", {
  writable: true,
  configurable: true,
  value: MockIntersectionObserver,
});
```

- [ ] **Step 11: Write `src/app/globals.css`**

```css
@import "tailwindcss";

@theme {
  --color-canvas: #0a0a0f;
  --color-surface: #111118;
  --color-ink: #e5e7eb;
  --color-ink-muted: #9ca3af;
  --color-accent: #22d3ee;
  --color-line: #ffffff1f;
  --font-sans: var(--font-space-grotesk), ui-sans-serif, system-ui, sans-serif;
  --font-mono: var(--font-jetbrains-mono), ui-monospace, monospace;
}

html {
  scroll-behavior: smooth;
}

body {
  background-color: var(--color-canvas);
  color: var(--color-ink);
}
```

- [ ] **Step 12: Write `src/app/layout.tsx`**

```tsx
import type { Metadata } from "next";
import { Space_Grotesk, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-space-grotesk",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Sainarayan Rajasekaran — Software Engineer",
  description:
    "Portfolio of Sainarayan Rajasekaran, a full-stack software engineer and Certified Ethical Hacker open to internship and graduate opportunities from 2026.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${spaceGrotesk.variable} ${jetbrainsMono.variable}`}>
      <body className="bg-canvas font-sans text-ink antialiased">{children}</body>
    </html>
  );
}
```

- [ ] **Step 13: Write a minimal `src/app/page.tsx` (replaced with the full page in Task 12)**

```tsx
export default function Home() {
  return (
    <main className="flex min-h-screen items-center justify-center">
      <p className="font-mono text-ink-muted">Portfolio scaffold ready.</p>
    </main>
  );
}
```

- [ ] **Step 14: Move the preserved avatar into `public/`**

```bash
cd "/w/Github/portfolio"
mkdir -p public
mv avatar-temp.jpg public/avatar.jpg
```

- [ ] **Step 15: Install dependencies**

```bash
cd "/w/Github/portfolio"
npm install
```

- [ ] **Step 16: Verify the project builds**

Run: `npm run build`
Expected: build completes with no errors, ending in a route summary that lists `/`.

- [ ] **Step 17: Verify the (empty) test suite runs**

Run: `npm test`
Expected: PASS (0 test files, `passWithNoTests` keeps the exit code at 0).

- [ ] **Step 18: Commit**

```bash
cd "/w/Github/portfolio"
git add -A
git commit -m "Scaffold Next.js portfolio with Tailwind v4 dark theme and Vitest"
```

---

## Task 2: Data layer — profile, experience, skills, projects, education, achievements

**Files:**
- Create: `src/data/profile.ts`, `src/data/profile.test.ts`
- Create: `src/data/experience.ts`, `src/data/experience.test.ts`
- Create: `src/data/skills.ts`, `src/data/skills.test.ts`
- Create: `src/data/projects.ts`, `src/data/projects.test.ts`
- Create: `src/data/education.ts`, `src/data/education.test.ts`
- Create: `src/data/achievements.ts`, `src/data/achievements.test.ts`

**Interfaces:**
- Consumes: nothing (leaf data layer).
- Produces: `profile` (name, roles: string[], tagline, summary, location, openTo, email, links.linkedin, links.github, avatar), `experience: ExperienceEntry[]` (company, role, period, location, bullets: string[]), `skills: SkillGroup[]` (category, items: string[]), `projects: Project[]` (slug, title, description, tech: string[], github?, award?, featured?), `education: EducationEntry[]` (institution, credential, period, status?), `achievements: Achievement[]` (title, detail). All section components in Tasks 5–11 import from these modules by name.

- [ ] **Step 1: Write the failing test for `profile`**

```ts
// src/data/profile.test.ts
import { describe, expect, it } from "vitest";
import { profile } from "./profile";

describe("profile data", () => {
  it("has a name and at least one rotating role", () => {
    expect(profile.name).toBe("Sainarayan Rajasekaran");
    expect(profile.roles.length).toBeGreaterThan(0);
  });

  it("has valid contact links", () => {
    expect(profile.email).toBe("shivank2002@gmail.com");
    expect(profile.links.linkedin).toMatch(/^https:\/\/www\.linkedin\.com\//);
    expect(profile.links.github).toMatch(/^https:\/\/github\.com\//);
  });

  it("does not expose a phone number or street address", () => {
    const serialized = JSON.stringify(profile);
    expect(serialized).not.toMatch(/regent street/i);
    expect(serialized).not.toMatch(/0459073324/);
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx vitest run src/data/profile.test.ts`
Expected: FAIL with "Cannot find module './profile'"

- [ ] **Step 3: Write `src/data/profile.ts`**

```ts
export const profile = {
  name: "Sainarayan Rajasekaran",
  roles: ["Software Engineer", "Cybersecurity Enthusiast", "Full-Stack Developer"],
  tagline:
    "Full-stack software engineer and Certified Ethical Hacker building and securing production systems.",
  summary:
    "Full-stack software engineer and Certified Ethical Hacker (CEH) with 2+ years of commercial experience building and securing production systems — from React frontends and Java Spring Boot APIs to AWS cloud infrastructure. Currently a Software Engineer at Egtrade while completing a Master of IT (Professional), specializing in Cybersecurity, at Deakin University, Melbourne. National hackathon winner — 1st place, Smart India Hackathon 2023 (Government of India) — for leading the team behind Fisher App, a real-time GPS coastal safety platform now a registered Government of India software copyright.",
  location: "Melbourne, Australia",
  openTo:
    "Open to internships and vacationer programs from September 2026, and graduate or full-time roles from 2027",
  email: "shivank2002@gmail.com",
  links: {
    linkedin: "https://www.linkedin.com/in/sainarayan-r",
    github: "https://github.com/RSainarayan",
  },
  avatar: "/avatar.jpg",
};
```

- [ ] **Step 4: Run it to verify it passes**

Run: `npx vitest run src/data/profile.test.ts`
Expected: PASS (3 tests)

- [ ] **Step 5: Write the failing test for `experience`**

```ts
// src/data/experience.test.ts
import { describe, expect, it } from "vitest";
import { experience } from "./experience";

describe("experience data", () => {
  it("lists Egtrade and Digital Power Links in reverse-chronological order", () => {
    expect(experience[0].company).toBe("Egtrade");
    expect(experience[1].company).toBe("Digital Power Links");
  });

  it("gives every entry at least one achievement bullet", () => {
    experience.forEach((entry) => {
      expect(entry.bullets.length).toBeGreaterThan(0);
    });
  });
});
```

- [ ] **Step 6: Run it to verify it fails**

Run: `npx vitest run src/data/experience.test.ts`
Expected: FAIL with "Cannot find module './experience'"

- [ ] **Step 7: Write `src/data/experience.ts`**

```ts
export interface ExperienceEntry {
  company: string;
  role: string;
  period: string;
  location: string;
  bullets: string[];
}

export const experience: ExperienceEntry[] = [
  {
    company: "Egtrade",
    role: "Software Engineer",
    period: "July 2025 – Present",
    location: "Melbourne, VIC, Australia",
    bullets: [
      "Develop and deliver full-stack features across a React frontend and Spring Boot backend within an Agile product team, following SDLC best practices from design through deployment.",
      "Manage and govern AWS cloud infrastructure (EC2, S3, RDS) — access management, environment configuration, and performance monitoring — to keep production systems secure and reliable.",
      "Drive change management through structured code reviews, CI/CD pipeline governance, and sprint-based release controls, ensuring auditable and high-quality software delivery.",
      "Identify and resolve cloud infrastructure vulnerabilities and resource bottlenecks, maintaining system integrity, performance, and cost efficiency.",
      "Collaborate with cross-functional stakeholders to translate business requirements into scalable technology solutions, communicating technical risk to non-technical audiences.",
    ],
  },
  {
    company: "Digital Power Links",
    role: "Junior Software Engineer",
    period: "February 2024 – April 2025",
    location: "Coimbatore, India",
    bullets: [
      "Built responsive, SaaS-style React UI components for energy-sector web applications serving internal and external users across multiple platforms.",
      "Developed and maintained RESTful APIs using Java Spring Boot, implementing authentication controls and input validation to secure data exchange between services.",
      "Designed and governed relational and NoSQL database schemas (MySQL, MongoDB), applying access controls and data integrity practices across production systems.",
      "Deployed and managed scalable cloud-hosted applications on AWS (EC2, S3, RDS), applying the principle of least privilege and cloud security best practices.",
      "Participated in Agile ceremonies including sprint planning, daily stand-ups, and retrospectives.",
    ],
  },
];
```

- [ ] **Step 8: Run it to verify it passes**

Run: `npx vitest run src/data/experience.test.ts`
Expected: PASS (2 tests)

- [ ] **Step 9: Write the failing test for `skills`**

```ts
// src/data/skills.test.ts
import { describe, expect, it } from "vitest";
import { skills } from "./skills";

describe("skills data", () => {
  it("includes the four expected skill categories", () => {
    const categories = skills.map((group) => group.category);
    expect(categories).toEqual([
      "Languages & Frameworks",
      "Cloud & DevOps",
      "Security",
      "Databases",
    ]);
  });

  it("gives every category at least one skill", () => {
    skills.forEach((group) => {
      expect(group.items.length).toBeGreaterThan(0);
    });
  });
});
```

- [ ] **Step 10: Run it to verify it fails**

Run: `npx vitest run src/data/skills.test.ts`
Expected: FAIL with "Cannot find module './skills'"

- [ ] **Step 11: Write `src/data/skills.ts`**

```ts
export interface SkillGroup {
  category: string;
  items: string[];
}

export const skills: SkillGroup[] = [
  {
    category: "Languages & Frameworks",
    items: ["React", "Next.js", "TypeScript", "Node.js", "Java", "Spring Boot"],
  },
  {
    category: "Cloud & DevOps",
    items: ["AWS EC2", "AWS S3", "AWS RDS", "AWS CodeDeploy", "CI/CD", "Docker"],
  },
  {
    category: "Security",
    items: [
      "Certified Ethical Hacker (CEH)",
      "Information Security Engineering",
      "NMap",
      "Burp Suite",
      "Wireshark",
    ],
  },
  {
    category: "Databases",
    items: ["MySQL", "MongoDB", "Database Integrity"],
  },
];
```

- [ ] **Step 12: Run it to verify it passes**

Run: `npx vitest run src/data/skills.test.ts`
Expected: PASS (2 tests)

- [ ] **Step 13: Write the failing test for `projects`**

```ts
// src/data/projects.test.ts
import { describe, expect, it } from "vitest";
import { projects } from "./projects";

describe("projects data", () => {
  it("features Fisher App with its award", () => {
    const fisherApp = projects.find((project) => project.slug === "fisher-app");
    expect(fisherApp).toBeDefined();
    expect(fisherApp?.featured).toBe(true);
    expect(fisherApp?.award).toMatch(/Smart India Hackathon/);
  });

  it("gives every project a GitHub link and at least one tech tag", () => {
    projects.forEach((project) => {
      expect(project.github).toMatch(/^https:\/\/github\.com\//);
      expect(project.tech.length).toBeGreaterThan(0);
    });
  });
});
```

- [ ] **Step 14: Run it to verify it fails**

Run: `npx vitest run src/data/projects.test.ts`
Expected: FAIL with "Cannot find module './projects'"

- [ ] **Step 15: Write `src/data/projects.ts`**

```ts
export interface Project {
  slug: string;
  title: string;
  description: string;
  tech: string[];
  github?: string;
  award?: string;
  featured?: boolean;
}

export const projects: Project[] = [
  {
    slug: "fisher-app",
    title: "Fisher App",
    description:
      "Real-time GPS coastal safety platform that alerts fishermen crossing into regions prone to boat overturning. Built the winning solution at Smart India Hackathon 2023; now a Government of India registered software copyright (Reg. No. SW-16663/2023).",
    tech: ["Node.js", "Flutter", "GPS/Geolocation"],
    github: "https://github.com/RSainarayan/Fishermanapp",
    award: "1st Place — Smart India Hackathon 2023",
    featured: true,
  },
  {
    slug: "clockinclockout",
    title: "ClockInClockOut",
    description:
      "Full-stack employee time-tracking and work-integration system for employers, covering shift clock-in/out, records, and reporting end to end.",
    tech: ["TypeScript", "React", "Node.js"],
    github: "https://github.com/RSainarayan/ClockInClockOut",
  },
  {
    slug: "wareniex",
    title: "Wareniex",
    description:
      "Smart warehouse stock automation application that tracks inventory movement and flags stock issues in real time.",
    tech: ["JavaScript", "Node.js"],
    github: "https://github.com/RSainarayan/SIT725-2025-Wareniex",
  },
  {
    slug: "devsecops-pipeline",
    title: "DevSecOps Pipeline",
    description:
      "Containerized deployment pipeline with security scanning built into CI/CD, applying DevSecOps practices to catch vulnerabilities before release.",
    tech: ["Docker", "CI/CD", "DevSecOps"],
    github: "https://github.com/RSainarayan/SIT753-8.2CDevSecOps",
  },
];
```

- [ ] **Step 16: Run it to verify it passes**

Run: `npx vitest run src/data/projects.test.ts`
Expected: PASS (2 tests)

- [ ] **Step 17: Write the failing test for `education`**

```ts
// src/data/education.test.ts
import { describe, expect, it } from "vitest";
import { education } from "./education";

describe("education data", () => {
  it("lists Deakin University as in progress and Sri Ramakrishna as complete", () => {
    expect(education[0].institution).toBe("Deakin University");
    expect(education[0].status).toBe("In progress");
    expect(education[1].institution).toBe("Sri Ramakrishna Engineering College");
    expect(education[1].status).toBeUndefined();
  });
});
```

- [ ] **Step 18: Run it to verify it fails**

Run: `npx vitest run src/data/education.test.ts`
Expected: FAIL with "Cannot find module './education'"

- [ ] **Step 19: Write `src/data/education.ts`**

```ts
export interface EducationEntry {
  institution: string;
  credential: string;
  period: string;
  status?: string;
}

export const education: EducationEntry[] = [
  {
    institution: "Deakin University",
    credential: "Master of IT (Professional), Cybersecurity Specialization",
    period: "July 2025 – February 2027",
    status: "In progress",
  },
  {
    institution: "Sri Ramakrishna Engineering College",
    credential: "Bachelor of Engineering, Computer Engineering",
    period: "2020 – 2024",
  },
];
```

- [ ] **Step 20: Run it to verify it passes**

Run: `npx vitest run src/data/education.test.ts`
Expected: PASS (1 test)

- [ ] **Step 21: Write the failing test for `achievements`**

```ts
// src/data/achievements.test.ts
import { describe, expect, it } from "vitest";
import { achievements } from "./achievements";

describe("achievements data", () => {
  it("includes the Smart India Hackathon win and CEH certification", () => {
    const titles = achievements.map((entry) => entry.title);
    expect(titles).toContain("1st Place — Smart India Hackathon 2023");
    expect(titles).toContain("Certified Ethical Hacker (CEH)");
  });
});
```

- [ ] **Step 22: Run it to verify it fails**

Run: `npx vitest run src/data/achievements.test.ts`
Expected: FAIL with "Cannot find module './achievements'"

- [ ] **Step 23: Write `src/data/achievements.ts`**

```ts
export interface Achievement {
  title: string;
  detail: string;
}

export const achievements: Achievement[] = [
  {
    title: "1st Place — Smart India Hackathon 2023",
    detail:
      "National hackathon organized by the Government of India; led the team behind Fisher App.",
  },
  {
    title: "Top 20 Finalist — Accenture Hackathon 2022",
    detail: "National-level hackathon finalist.",
  },
  {
    title: "Certified Ethical Hacker (CEH)",
    detail: "Certification in offensive security and ethical hacking practices.",
  },
];
```

- [ ] **Step 24: Run it to verify it passes**

Run: `npx vitest run src/data/achievements.test.ts`
Expected: PASS (1 test)

- [ ] **Step 25: Run the full test suite**

Run: `npm test`
Expected: PASS (11 tests across 6 files)

- [ ] **Step 26: Commit**

```bash
cd "/w/Github/portfolio"
git add src/data
git commit -m "Add typed content data layer for profile, experience, skills, projects, education, achievements"
```

---

## Task 3: UI primitives — Section, Badge, Card

**Files:**
- Create: `src/components/ui/Section.tsx`, `src/components/ui/Section.test.tsx`
- Create: `src/components/ui/Badge.tsx`, `src/components/ui/Badge.test.tsx`
- Create: `src/components/ui/Card.tsx`, `src/components/ui/Card.test.tsx`

**Interfaces:**
- Consumes: nothing beyond React.
- Produces: `Section({ id, eyebrow?, title, subtitle?, children })`, `Badge({ children, variant?: "default" | "accent" })`, `Card({ children, className? })`. All section components in Tasks 5–11 wrap their content in `Section` and use `Badge`/`Card` for tags and panels.

- [ ] **Step 1: Write the failing test for `Section`**

```tsx
// src/components/ui/Section.test.tsx
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Section } from "./Section";

describe("Section", () => {
  it("renders the id, title, eyebrow, subtitle, and children", () => {
    render(
      <Section id="about" eyebrow="About" title="Who I am" subtitle="A short intro">
        <p>Body content</p>
      </Section>
    );

    expect(document.getElementById("about")).not.toBeNull();
    expect(screen.getByText("About")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Who I am" })).toBeInTheDocument();
    expect(screen.getByText("A short intro")).toBeInTheDocument();
    expect(screen.getByText("Body content")).toBeInTheDocument();
  });

  it("omits the eyebrow and subtitle when not provided", () => {
    render(
      <Section id="contact" title="Let's talk">
        <p>Body</p>
      </Section>
    );

    expect(screen.queryByText("Let's talk")).toBeInTheDocument();
    expect(screen.queryByText("A short intro")).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx vitest run src/components/ui/Section.test.tsx`
Expected: FAIL with "Cannot find module './Section'"

- [ ] **Step 3: Write `src/components/ui/Section.tsx`**

```tsx
import type { ReactNode } from "react";

interface SectionProps {
  id: string;
  eyebrow?: string;
  title: string;
  subtitle?: string;
  children: ReactNode;
}

export function Section({ id, eyebrow, title, subtitle, children }: SectionProps) {
  return (
    <section id={id} className="scroll-mt-24 py-20 px-6 md:px-12 max-w-5xl mx-auto">
      <div className="mb-10">
        {eyebrow && (
          <p className="font-mono text-sm text-accent uppercase tracking-widest mb-2">
            {eyebrow}
          </p>
        )}
        <h2 className="text-3xl md:text-4xl font-semibold text-ink">{title}</h2>
        {subtitle && <p className="mt-3 text-ink-muted max-w-2xl">{subtitle}</p>}
      </div>
      {children}
    </section>
  );
}
```

- [ ] **Step 4: Run it to verify it passes**

Run: `npx vitest run src/components/ui/Section.test.tsx`
Expected: PASS (2 tests)

- [ ] **Step 5: Write the failing test for `Badge`**

```tsx
// src/components/ui/Badge.test.tsx
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Badge } from "./Badge";

describe("Badge", () => {
  it("renders its children", () => {
    render(<Badge>React</Badge>);
    expect(screen.getByText("React")).toBeInTheDocument();
  });

  it("applies accent styling when variant is accent", () => {
    render(<Badge variant="accent">Featured</Badge>);
    expect(screen.getByText("Featured").className).toMatch(/text-accent/);
  });
});
```

- [ ] **Step 6: Run it to verify it fails**

Run: `npx vitest run src/components/ui/Badge.test.tsx`
Expected: FAIL with "Cannot find module './Badge'"

- [ ] **Step 7: Write `src/components/ui/Badge.tsx`**

```tsx
import type { ReactNode } from "react";

interface BadgeProps {
  children: ReactNode;
  variant?: "default" | "accent";
}

export function Badge({ children, variant = "default" }: BadgeProps) {
  const styles =
    variant === "accent"
      ? "border-accent/40 text-accent bg-accent/10"
      : "border-line text-ink-muted bg-surface";

  return (
    <span
      className={`inline-flex items-center rounded-full border px-3 py-1 font-mono text-xs ${styles}`}
    >
      {children}
    </span>
  );
}
```

- [ ] **Step 8: Run it to verify it passes**

Run: `npx vitest run src/components/ui/Badge.test.tsx`
Expected: PASS (2 tests)

- [ ] **Step 9: Write the failing test for `Card`**

```tsx
// src/components/ui/Card.test.tsx
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Card } from "./Card";

describe("Card", () => {
  it("renders its children inside a bordered panel", () => {
    render(
      <Card>
        <p>Card content</p>
      </Card>
    );
    expect(screen.getByText("Card content")).toBeInTheDocument();
  });

  it("merges a custom className with the base styles", () => {
    render(
      <Card className="border-accent/40">
        <p>Featured</p>
      </Card>
    );
    expect(screen.getByText("Featured").parentElement?.className).toMatch(/border-accent\/40/);
  });
});
```

- [ ] **Step 10: Run it to verify it fails**

Run: `npx vitest run src/components/ui/Card.test.tsx`
Expected: FAIL with "Cannot find module './Card'"

- [ ] **Step 11: Write `src/components/ui/Card.tsx`**

```tsx
import type { ReactNode } from "react";

interface CardProps {
  children: ReactNode;
  className?: string;
}

export function Card({ children, className = "" }: CardProps) {
  return (
    <div
      className={`rounded-xl border border-line bg-surface p-6 transition-all duration-300 hover:border-accent/50 hover:shadow-[0_0_24px_-8px_#22d3ee] ${className}`}
    >
      {children}
    </div>
  );
}
```

- [ ] **Step 12: Run it to verify it passes**

Run: `npx vitest run src/components/ui/Card.test.tsx`
Expected: PASS (2 tests)

- [ ] **Step 13: Run the full test suite and commit**

Run: `npm test`
Expected: PASS (17 tests across 9 files)

```bash
cd "/w/Github/portfolio"
git add src/components/ui/Section.tsx src/components/ui/Section.test.tsx src/components/ui/Badge.tsx src/components/ui/Badge.test.tsx src/components/ui/Card.tsx src/components/ui/Card.test.tsx
git commit -m "Add Section, Badge, and Card UI primitives"
```

---

## Task 4: RevealOnScroll and Nav (scroll-spy + mobile menu)

**Files:**
- Create: `src/components/ui/RevealOnScroll.tsx`, `src/components/ui/RevealOnScroll.test.tsx`
- Create: `src/lib/nav-items.ts`
- Create: `src/components/ui/Nav.tsx`, `src/components/ui/Nav.test.tsx`

**Interfaces:**
- Consumes: `IntersectionObserver` mock from `vitest.setup.ts` (Task 1).
- Produces: `RevealOnScroll({ children, delay?, className? })` (used by every section component in Tasks 6–11), `navItems: NavItem[]` (id, label), `Nav()` (rendered once in `page.tsx`, Task 12).

- [ ] **Step 1: Write the failing test for `RevealOnScroll`**

```tsx
// src/components/ui/RevealOnScroll.test.tsx
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { RevealOnScroll } from "./RevealOnScroll";

describe("RevealOnScroll", () => {
  it("renders its children", () => {
    render(
      <RevealOnScroll>
        <p>Revealed content</p>
      </RevealOnScroll>
    );
    expect(screen.getByText("Revealed content")).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx vitest run src/components/ui/RevealOnScroll.test.tsx`
Expected: FAIL with "Cannot find module './RevealOnScroll'"

- [ ] **Step 3: Write `src/components/ui/RevealOnScroll.tsx`**

```tsx
"use client";

import { motion } from "framer-motion";
import type { ReactNode } from "react";

interface RevealOnScrollProps {
  children: ReactNode;
  delay?: number;
  className?: string;
}

export function RevealOnScroll({ children, delay = 0, className = "" }: RevealOnScrollProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-80px" }}
      transition={{ duration: 0.5, delay }}
      className={className}
    >
      {children}
    </motion.div>
  );
}
```

- [ ] **Step 4: Run it to verify it passes**

Run: `npx vitest run src/components/ui/RevealOnScroll.test.tsx`
Expected: PASS (1 test)

- [ ] **Step 5: Write `src/lib/nav-items.ts` (no test — static data consumed by the test in Step 6)**

```ts
export interface NavItem {
  id: string;
  label: string;
}

export const navItems: NavItem[] = [
  { id: "about", label: "About" },
  { id: "experience", label: "Experience" },
  { id: "skills", label: "Skills" },
  { id: "projects", label: "Projects" },
  { id: "education", label: "Education" },
  { id: "contact", label: "Contact" },
];
```

- [ ] **Step 6: Write the failing test for `Nav`**

```tsx
// src/components/ui/Nav.test.tsx
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Nav } from "./Nav";

describe("Nav", () => {
  it("renders a link for every nav item", () => {
    render(<Nav />);
    expect(screen.getAllByRole("link", { name: "About" }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("link", { name: "Contact" }).length).toBeGreaterThan(0);
  });

  it("toggles the mobile menu on button click", async () => {
    const user = userEvent.setup();
    render(<Nav />);

    const toggle = screen.getByRole("button", { name: "Toggle menu" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");

    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
  });
});
```

- [ ] **Step 7: Run it to verify it fails**

Run: `npx vitest run src/components/ui/Nav.test.tsx`
Expected: FAIL with "Cannot find module './Nav'"

- [ ] **Step 8: Write `src/components/ui/Nav.tsx`**

```tsx
"use client";

import { useEffect, useState } from "react";
import { Menu, X } from "lucide-react";
import { navItems } from "@/lib/nav-items";

export function Nav() {
  const [activeId, setActiveId] = useState<string>(navItems[0].id);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const sections = navItems
      .map((item) => document.getElementById(item.id))
      .filter((el): el is HTMLElement => el !== null);

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.find((entry) => entry.isIntersecting);
        if (visible) setActiveId(visible.target.id);
      },
      { rootMargin: "-40% 0px -40% 0px" }
    );

    sections.forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, []);

  return (
    <header className="fixed top-0 left-0 right-0 z-50 border-b border-line bg-canvas/80 backdrop-blur">
      <nav className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4 md:px-12">
        <a href="#hero" className="font-mono text-sm text-ink">
          sai<span className="text-accent">.</span>dev
        </a>

        <ul className="hidden gap-6 md:flex">
          {navItems.map((item) => (
            <li key={item.id}>
              <a
                href={`#${item.id}`}
                className={`font-mono text-sm transition-colors ${
                  activeId === item.id ? "text-accent" : "text-ink-muted hover:text-ink"
                }`}
              >
                {item.label}
              </a>
            </li>
          ))}
        </ul>

        <button
          type="button"
          aria-label="Toggle menu"
          aria-expanded={menuOpen}
          className="text-ink md:hidden"
          onClick={() => setMenuOpen((open) => !open)}
        >
          {menuOpen ? <X size={20} /> : <Menu size={20} />}
        </button>
      </nav>

      {menuOpen && (
        <ul className="flex flex-col gap-4 border-t border-line px-6 py-4 md:hidden">
          {navItems.map((item) => (
            <li key={item.id}>
              <a
                href={`#${item.id}`}
                className="font-mono text-sm text-ink-muted hover:text-ink"
                onClick={() => setMenuOpen(false)}
              >
                {item.label}
              </a>
            </li>
          ))}
        </ul>
      )}
    </header>
  );
}
```

- [ ] **Step 9: Run it to verify it passes**

Run: `npx vitest run src/components/ui/Nav.test.tsx`
Expected: PASS (2 tests)

- [ ] **Step 10: Run the full test suite and commit**

Run: `npm test`
Expected: PASS (20 tests across 11 files)

```bash
cd "/w/Github/portfolio"
git add src/components/ui/RevealOnScroll.tsx src/components/ui/RevealOnScroll.test.tsx src/lib/nav-items.ts src/components/ui/Nav.tsx src/components/ui/Nav.test.tsx
git commit -m "Add RevealOnScroll wrapper and sticky Nav with scroll-spy and mobile menu"
```

---

## Task 5: Hero section

**Files:**
- Create: `src/components/sections/Hero.tsx`, `src/components/sections/Hero.test.tsx`

**Interfaces:**
- Consumes: `profile` (Task 2).
- Produces: `Hero()`, rendered in `page.tsx` (Task 12) as the `#hero` landing section.

- [ ] **Step 1: Write the failing test**

```tsx
// src/components/sections/Hero.test.tsx
import { describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { Hero } from "./Hero";
import { profile } from "@/data/profile";

describe("Hero", () => {
  it("renders the name, tagline, and first role", () => {
    render(<Hero />);
    expect(screen.getByRole("heading", { name: profile.name })).toBeInTheDocument();
    expect(screen.getByText(profile.tagline)).toBeInTheDocument();
    expect(screen.getByTestId("rotating-role")).toHaveTextContent(profile.roles[0]);
  });

  it("cycles to the next role after the interval elapses", () => {
    vi.useFakeTimers();
    render(<Hero />);

    act(() => {
      vi.advanceTimersByTime(2800);
    });

    expect(screen.getByTestId("rotating-role")).toHaveTextContent(profile.roles[1]);
    vi.useRealTimers();
  });

  it("links the CTAs to the projects and contact sections", () => {
    render(<Hero />);
    expect(screen.getByRole("link", { name: "View projects" })).toHaveAttribute(
      "href",
      "#projects"
    );
    expect(screen.getByRole("link", { name: "Contact me" })).toHaveAttribute("href", "#contact");
  });

  it("renders the profile avatar", () => {
    render(<Hero />);
    const avatar = screen.getByAltText(profile.name);
    expect(avatar).toBeInTheDocument();
    expect(avatar.getAttribute("src")).toMatch(/avatar/);
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx vitest run src/components/sections/Hero.test.tsx`
Expected: FAIL with "Cannot find module './Hero'"

- [ ] **Step 3: Write `src/components/sections/Hero.tsx`**

```tsx
"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { motion } from "framer-motion";
import { profile } from "@/data/profile";

export function Hero() {
  const [roleIndex, setRoleIndex] = useState(0);

  useEffect(() => {
    const interval = setInterval(() => {
      setRoleIndex((index) => (index + 1) % profile.roles.length);
    }, 2800);
    return () => clearInterval(interval);
  }, []);

  return (
    <section
      id="hero"
      className="flex min-h-screen flex-col items-center justify-center px-6 text-center"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.5 }}
      >
        <Image
          src={profile.avatar}
          alt={profile.name}
          width={128}
          height={128}
          priority
          className="rounded-full border border-line object-cover"
        />
      </motion.div>

      <motion.p
        initial={{ opacity: 0, y: -12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="mt-6 font-mono text-sm uppercase tracking-widest text-accent"
      >
        {profile.location}
      </motion.p>

      <motion.h1
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, delay: 0.1 }}
        className="mt-4 text-4xl font-semibold text-ink md:text-6xl"
      >
        {profile.name}
      </motion.h1>

      <motion.p
        key={roleIndex}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.4 }}
        className="mt-4 font-mono text-lg text-ink-muted md:text-xl"
        data-testid="rotating-role"
      >
        {profile.roles[roleIndex]}
      </motion.p>

      <motion.p
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.5, delay: 0.2 }}
        className="mt-6 max-w-xl text-ink-muted"
      >
        {profile.tagline}
      </motion.p>

      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.5, delay: 0.3 }}
        className="mt-8 flex flex-wrap justify-center gap-4"
      >
        <a
          href="#projects"
          className="rounded-lg bg-accent px-6 py-3 font-mono text-sm text-canvas transition-transform hover:scale-105"
        >
          View projects
        </a>
        <a
          href="#contact"
          className="rounded-lg border border-line px-6 py-3 font-mono text-sm text-ink transition-colors hover:border-accent hover:text-accent"
        >
          Contact me
        </a>
      </motion.div>
    </section>
  );
}
```

- [ ] **Step 4: Run it to verify it passes**

Run: `npx vitest run src/components/sections/Hero.test.tsx`
Expected: PASS (4 tests)

- [ ] **Step 5: Run the full test suite and commit**

Run: `npm test`
Expected: PASS (24 tests across 12 files)

```bash
cd "/w/Github/portfolio"
git add src/components/sections/Hero.tsx src/components/sections/Hero.test.tsx
git commit -m "Add Hero section with rotating-role animation"
```

---

## Task 6: About section

**Files:**
- Create: `src/components/sections/About.tsx`, `src/components/sections/About.test.tsx`

**Interfaces:**
- Consumes: `Section` (Task 3), `Badge` (Task 3), `RevealOnScroll` (Task 4), `profile` (Task 2).
- Produces: `About()`, rendered in `page.tsx` (Task 12) as the `#about` section.

- [ ] **Step 1: Write the failing test**

```tsx
// src/components/sections/About.test.tsx
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { About } from "./About";
import { profile } from "@/data/profile";

describe("About", () => {
  it("renders the summary and open-to badge", () => {
    render(<About />);
    expect(screen.getByText(profile.summary)).toBeInTheDocument();
    expect(screen.getByText(profile.openTo)).toBeInTheDocument();
    expect(screen.getByText(profile.location)).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx vitest run src/components/sections/About.test.tsx`
Expected: FAIL with "Cannot find module './About'"

- [ ] **Step 3: Write `src/components/sections/About.tsx`**

```tsx
import { Section } from "@/components/ui/Section";
import { Badge } from "@/components/ui/Badge";
import { RevealOnScroll } from "@/components/ui/RevealOnScroll";
import { profile } from "@/data/profile";

export function About() {
  return (
    <Section id="about" eyebrow="About" title="Who I am">
      <RevealOnScroll>
        <p className="max-w-2xl text-ink-muted leading-relaxed">{profile.summary}</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Badge variant="accent">{profile.openTo}</Badge>
          <Badge>{profile.location}</Badge>
        </div>
      </RevealOnScroll>
    </Section>
  );
}
```

- [ ] **Step 4: Run it to verify it passes**

Run: `npx vitest run src/components/sections/About.test.tsx`
Expected: PASS (1 test)

- [ ] **Step 5: Run the full test suite and commit**

Run: `npm test`
Expected: PASS (25 tests across 13 files)

```bash
cd "/w/Github/portfolio"
git add src/components/sections/About.tsx src/components/sections/About.test.tsx
git commit -m "Add About section"
```

---

## Task 7: Experience section

**Files:**
- Create: `src/components/sections/Experience.tsx`, `src/components/sections/Experience.test.tsx`

**Interfaces:**
- Consumes: `Section`, `Card` (Task 3), `RevealOnScroll` (Task 4), `experience` (Task 2).
- Produces: `Experience()`, rendered in `page.tsx` (Task 12) as the `#experience` section.

- [ ] **Step 1: Write the failing test**

```tsx
// src/components/sections/Experience.test.tsx
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Experience } from "./Experience";
import { experience } from "@/data/experience";

describe("Experience", () => {
  it("renders every company, role, and first bullet", () => {
    render(<Experience />);
    experience.forEach((entry) => {
      expect(
        screen.getByRole("heading", { name: `${entry.role} · ${entry.company}` })
      ).toBeInTheDocument();
      expect(screen.getByText(entry.bullets[0])).toBeInTheDocument();
    });
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx vitest run src/components/sections/Experience.test.tsx`
Expected: FAIL with "Cannot find module './Experience'"

- [ ] **Step 3: Write `src/components/sections/Experience.tsx`**

```tsx
import { Section } from "@/components/ui/Section";
import { Card } from "@/components/ui/Card";
import { RevealOnScroll } from "@/components/ui/RevealOnScroll";
import { experience } from "@/data/experience";

export function Experience() {
  return (
    <Section id="experience" eyebrow="Experience" title="Where I've worked">
      <div className="flex flex-col gap-6">
        {experience.map((entry, index) => (
          <RevealOnScroll key={entry.company} delay={index * 0.1}>
            <Card>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-xl font-semibold text-ink">
                  {entry.role} · {entry.company}
                </h3>
                <span className="font-mono text-xs text-ink-muted">{entry.period}</span>
              </div>
              <p className="mt-1 font-mono text-xs text-ink-muted">{entry.location}</p>
              <ul className="mt-4 flex flex-col gap-2">
                {entry.bullets.map((bullet) => (
                  <li key={bullet} className="flex gap-2 text-ink-muted">
                    <span className="text-accent">›</span>
                    <span>{bullet}</span>
                  </li>
                ))}
              </ul>
            </Card>
          </RevealOnScroll>
        ))}
      </div>
    </Section>
  );
}
```

- [ ] **Step 4: Run it to verify it passes**

Run: `npx vitest run src/components/sections/Experience.test.tsx`
Expected: PASS (1 test)

- [ ] **Step 5: Run the full test suite and commit**

Run: `npm test`
Expected: PASS (26 tests across 14 files)

```bash
cd "/w/Github/portfolio"
git add src/components/sections/Experience.tsx src/components/sections/Experience.test.tsx
git commit -m "Add Experience section"
```

---

## Task 8: Skills section

**Files:**
- Create: `src/components/sections/Skills.tsx`, `src/components/sections/Skills.test.tsx`

**Interfaces:**
- Consumes: `Section`, `Badge` (Task 3), `RevealOnScroll` (Task 4), `skills` (Task 2).
- Produces: `Skills()`, rendered in `page.tsx` (Task 12) as the `#skills` section.

- [ ] **Step 1: Write the failing test**

```tsx
// src/components/sections/Skills.test.tsx
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Skills } from "./Skills";
import { skills } from "@/data/skills";

describe("Skills", () => {
  it("renders every category heading and its skill items", () => {
    render(<Skills />);
    skills.forEach((group) => {
      expect(screen.getByText(group.category)).toBeInTheDocument();
      group.items.forEach((item) => {
        expect(screen.getAllByText(item).length).toBeGreaterThan(0);
      });
    });
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx vitest run src/components/sections/Skills.test.tsx`
Expected: FAIL with "Cannot find module './Skills'"

- [ ] **Step 3: Write `src/components/sections/Skills.tsx`**

```tsx
import { Section } from "@/components/ui/Section";
import { Badge } from "@/components/ui/Badge";
import { RevealOnScroll } from "@/components/ui/RevealOnScroll";
import { skills } from "@/data/skills";

export function Skills() {
  return (
    <Section id="skills" eyebrow="Skills" title="What I work with">
      <div className="grid gap-8 sm:grid-cols-2">
        {skills.map((group, index) => (
          <RevealOnScroll key={group.category} delay={index * 0.1}>
            <h3 className="font-mono text-sm uppercase tracking-widest text-ink-muted">
              {group.category}
            </h3>
            <div className="mt-3 flex flex-wrap gap-2">
              {group.items.map((item) => (
                <Badge key={item}>{item}</Badge>
              ))}
            </div>
          </RevealOnScroll>
        ))}
      </div>
    </Section>
  );
}
```

- [ ] **Step 4: Run it to verify it passes**

Run: `npx vitest run src/components/sections/Skills.test.tsx`
Expected: PASS (1 test)

- [ ] **Step 5: Run the full test suite and commit**

Run: `npm test`
Expected: PASS (27 tests across 15 files)

```bash
cd "/w/Github/portfolio"
git add src/components/sections/Skills.tsx src/components/sections/Skills.test.tsx
git commit -m "Add Skills section"
```

---

## Task 9: Projects section

**Files:**
- Create: `src/components/sections/Projects.tsx`, `src/components/sections/Projects.test.tsx`

**Interfaces:**
- Consumes: `Section`, `Card`, `Badge` (Task 3), `RevealOnScroll` (Task 4), `projects` (Task 2).
- Produces: `Projects()`, rendered in `page.tsx` (Task 12) as the `#projects` section.

- [ ] **Step 1: Write the failing test**

```tsx
// src/components/sections/Projects.test.tsx
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Projects } from "./Projects";
import { projects } from "@/data/projects";

describe("Projects", () => {
  it("renders every project title, GitHub link, and the Fisher App award", () => {
    render(<Projects />);
    projects.forEach((project) => {
      expect(screen.getByRole("heading", { name: project.title })).toBeInTheDocument();
    });

    expect(screen.getAllByRole("link", { name: "View on GitHub →" }).length).toBeGreaterThan(0);

    const fisherApp = projects.find((project) => project.slug === "fisher-app")!;
    expect(screen.getByText(fisherApp.award!)).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx vitest run src/components/sections/Projects.test.tsx`
Expected: FAIL with "Cannot find module './Projects'"

- [ ] **Step 3: Write `src/components/sections/Projects.tsx`**

```tsx
import { Section } from "@/components/ui/Section";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { RevealOnScroll } from "@/components/ui/RevealOnScroll";
import { projects } from "@/data/projects";

export function Projects() {
  return (
    <Section id="projects" eyebrow="Projects" title="What I've built">
      <div className="grid gap-6 md:grid-cols-2">
        {projects.map((project, index) => (
          <RevealOnScroll key={project.slug} delay={index * 0.1}>
            <Card className={project.featured ? "border-accent/40" : ""}>
              {project.award && <Badge variant="accent">{project.award}</Badge>}
              <h3 className="mt-3 text-xl font-semibold text-ink">{project.title}</h3>
              <p className="mt-2 text-ink-muted">{project.description}</p>
              <div className="mt-4 flex flex-wrap gap-2">
                {project.tech.map((tech) => (
                  <Badge key={tech}>{tech}</Badge>
                ))}
              </div>
              {project.github && (
                <a
                  href={project.github}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-4 inline-block font-mono text-sm text-accent hover:underline"
                >
                  View on GitHub →
                </a>
              )}
            </Card>
          </RevealOnScroll>
        ))}
      </div>
    </Section>
  );
}
```

- [ ] **Step 4: Run it to verify it passes**

Run: `npx vitest run src/components/sections/Projects.test.tsx`
Expected: PASS (1 test)

- [ ] **Step 5: Run the full test suite and commit**

Run: `npm test`
Expected: PASS (28 tests across 16 files)

```bash
cd "/w/Github/portfolio"
git add src/components/sections/Projects.tsx src/components/sections/Projects.test.tsx
git commit -m "Add Projects section with featured Fisher App card"
```

---

## Task 10: Education & Achievements section

**Files:**
- Create: `src/components/sections/EducationAchievements.tsx`, `src/components/sections/EducationAchievements.test.tsx`

**Interfaces:**
- Consumes: `Section`, `Card` (Task 3), `RevealOnScroll` (Task 4), `education`, `achievements` (Task 2).
- Produces: `EducationAchievements()`, rendered in `page.tsx` (Task 12) as the `#education` section.

- [ ] **Step 1: Write the failing test**

```tsx
// src/components/sections/EducationAchievements.test.tsx
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { EducationAchievements } from "./EducationAchievements";
import { education } from "@/data/education";
import { achievements } from "@/data/achievements";

describe("EducationAchievements", () => {
  it("renders every institution and achievement title", () => {
    render(<EducationAchievements />);
    education.forEach((entry) => {
      expect(screen.getByText(entry.institution)).toBeInTheDocument();
    });
    achievements.forEach((entry) => {
      expect(screen.getByText(entry.title)).toBeInTheDocument();
    });
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx vitest run src/components/sections/EducationAchievements.test.tsx`
Expected: FAIL with "Cannot find module './EducationAchievements'"

- [ ] **Step 3: Write `src/components/sections/EducationAchievements.tsx`**

```tsx
import { Section } from "@/components/ui/Section";
import { Card } from "@/components/ui/Card";
import { RevealOnScroll } from "@/components/ui/RevealOnScroll";
import { education } from "@/data/education";
import { achievements } from "@/data/achievements";

export function EducationAchievements() {
  return (
    <Section id="education" eyebrow="Education & Achievements" title="Background">
      <div className="grid gap-10 md:grid-cols-2">
        <div>
          <h3 className="font-mono text-sm uppercase tracking-widest text-ink-muted">
            Education
          </h3>
          <div className="mt-4 flex flex-col gap-4">
            {education.map((entry) => (
              <RevealOnScroll key={entry.institution}>
                <Card>
                  <h4 className="font-semibold text-ink">{entry.institution}</h4>
                  <p className="mt-1 text-ink-muted">{entry.credential}</p>
                  <p className="mt-1 font-mono text-xs text-ink-muted">
                    {entry.period}
                    {entry.status ? ` · ${entry.status}` : ""}
                  </p>
                </Card>
              </RevealOnScroll>
            ))}
          </div>
        </div>

        <div>
          <h3 className="font-mono text-sm uppercase tracking-widest text-ink-muted">
            Achievements
          </h3>
          <div className="mt-4 flex flex-col gap-4">
            {achievements.map((entry) => (
              <RevealOnScroll key={entry.title}>
                <Card>
                  <h4 className="font-semibold text-ink">{entry.title}</h4>
                  {entry.detail && <p className="mt-1 text-ink-muted">{entry.detail}</p>}
                </Card>
              </RevealOnScroll>
            ))}
          </div>
        </div>
      </div>
    </Section>
  );
}
```

- [ ] **Step 4: Run it to verify it passes**

Run: `npx vitest run src/components/sections/EducationAchievements.test.tsx`
Expected: PASS (1 test)

- [ ] **Step 5: Run the full test suite and commit**

Run: `npm test`
Expected: PASS (29 tests across 17 files)

```bash
cd "/w/Github/portfolio"
git add src/components/sections/EducationAchievements.tsx src/components/sections/EducationAchievements.test.tsx
git commit -m "Add Education and Achievements section"
```

---

## Task 11: Contact section and Footer

**Files:**
- Create: `src/components/sections/Contact.tsx`, `src/components/sections/Contact.test.tsx`
- Create: `src/components/sections/Footer.tsx`, `src/components/sections/Footer.test.tsx`

**Interfaces:**
- Consumes: `Section` (Task 3), `RevealOnScroll` (Task 4), `profile` (Task 2).
- Produces: `Contact()` and `Footer()`, rendered in `page.tsx` (Task 12) as the `#contact` section and the page footer.

- [ ] **Step 1: Write the failing test for `Contact`**

```tsx
// src/components/sections/Contact.test.tsx
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Contact } from "./Contact";
import { profile } from "@/data/profile";

describe("Contact", () => {
  it("renders the email, LinkedIn, and GitHub links", () => {
    render(<Contact />);
    expect(screen.getByRole("link", { name: profile.email })).toHaveAttribute(
      "href",
      `mailto:${profile.email}`
    );
    expect(screen.getByRole("link", { name: "LinkedIn" })).toHaveAttribute(
      "href",
      profile.links.linkedin
    );
    expect(screen.getByRole("link", { name: "GitHub" })).toHaveAttribute(
      "href",
      profile.links.github
    );
  });

  it("renders a form with name, email, and message fields", () => {
    render(<Contact />);
    expect(screen.getByLabelText("Name")).toBeInTheDocument();
    expect(screen.getByLabelText("Email")).toBeInTheDocument();
    expect(screen.getByLabelText("Message")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send message" })).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx vitest run src/components/sections/Contact.test.tsx`
Expected: FAIL with "Cannot find module './Contact'"

- [ ] **Step 3: Write `src/components/sections/Contact.tsx`**

```tsx
import { Mail, Linkedin, Github } from "lucide-react";
import { Section } from "@/components/ui/Section";
import { RevealOnScroll } from "@/components/ui/RevealOnScroll";
import { profile } from "@/data/profile";

const FORMSPREE_ENDPOINT = "https://formspree.io/f/REPLACE_WITH_YOUR_FORM_ID";

export function Contact() {
  return (
    <Section id="contact" eyebrow="Contact" title="Let's talk">
      <RevealOnScroll>
        <p className="max-w-xl text-ink-muted">
          I&apos;m open to internship, vacationer, and graduate opportunities in software
          engineering or technology risk. Reach out directly or send a message below.
        </p>

        <div className="mt-6 flex flex-wrap gap-4 font-mono text-sm">
          <a
            href={`mailto:${profile.email}`}
            className="flex items-center gap-2 text-accent hover:underline"
          >
            <Mail size={16} aria-hidden="true" />
            {profile.email}
          </a>
          <a
            href={profile.links.linkedin}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-2 text-accent hover:underline"
          >
            <Linkedin size={16} aria-hidden="true" />
            LinkedIn
          </a>
          <a
            href={profile.links.github}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-2 text-accent hover:underline"
          >
            <Github size={16} aria-hidden="true" />
            GitHub
          </a>
        </div>

        <form
          action={FORMSPREE_ENDPOINT}
          method="POST"
          className="mt-8 flex max-w-xl flex-col gap-4"
        >
          <label className="flex flex-col gap-1 font-mono text-xs text-ink-muted">
            Name
            <input
              type="text"
              name="name"
              required
              className="rounded-lg border border-line bg-surface px-4 py-2 text-ink focus:border-accent focus:outline-none"
            />
          </label>
          <label className="flex flex-col gap-1 font-mono text-xs text-ink-muted">
            Email
            <input
              type="email"
              name="email"
              required
              className="rounded-lg border border-line bg-surface px-4 py-2 text-ink focus:border-accent focus:outline-none"
            />
          </label>
          <label className="flex flex-col gap-1 font-mono text-xs text-ink-muted">
            Message
            <textarea
              name="message"
              rows={4}
              required
              className="rounded-lg border border-line bg-surface px-4 py-2 text-ink focus:border-accent focus:outline-none"
            />
          </label>
          <button
            type="submit"
            className="self-start rounded-lg bg-accent px-6 py-3 font-mono text-sm text-canvas transition-transform hover:scale-105"
          >
            Send message
          </button>
        </form>
      </RevealOnScroll>
    </Section>
  );
}
```

- [ ] **Step 4: Run it to verify it passes**

Run: `npx vitest run src/components/sections/Contact.test.tsx`
Expected: PASS (2 tests)

- [ ] **Step 5: Write the failing test for `Footer`**

```tsx
// src/components/sections/Footer.test.tsx
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Footer } from "./Footer";
import { profile } from "@/data/profile";

describe("Footer", () => {
  it("renders the current year and the person's name", () => {
    render(<Footer />);
    const year = new Date().getFullYear().toString();
    expect(screen.getByText(new RegExp(year))).toBeInTheDocument();
    expect(screen.getByText(new RegExp(profile.name))).toBeInTheDocument();
  });
});
```

- [ ] **Step 6: Run it to verify it fails**

Run: `npx vitest run src/components/sections/Footer.test.tsx`
Expected: FAIL with "Cannot find module './Footer'"

- [ ] **Step 7: Write `src/components/sections/Footer.tsx`**

```tsx
import { profile } from "@/data/profile";

export function Footer() {
  return (
    <footer className="border-t border-line px-6 py-8 text-center font-mono text-xs text-ink-muted">
      <p>
        © {new Date().getFullYear()} {profile.name}. Built with Next.js, deployed on Vercel.
      </p>
    </footer>
  );
}
```

- [ ] **Step 8: Run it to verify it passes**

Run: `npx vitest run src/components/sections/Footer.test.tsx`
Expected: PASS (1 test)

- [ ] **Step 9: Run the full test suite and commit**

Run: `npm test`
Expected: PASS (32 tests across 19 files)

```bash
cd "/w/Github/portfolio"
git add src/components/sections/Contact.tsx src/components/sections/Contact.test.tsx src/components/sections/Footer.tsx src/components/sections/Footer.test.tsx
git commit -m "Add Contact section with Formspree form and Footer"
```

**Note for Task 13:** the Formspree endpoint above is a placeholder (`REPLACE_WITH_YOUR_FORM_ID`) — Task 13's README documents how Sainarayan creates a free Formspree form and swaps in the real endpoint after deploy.

---

## Task 12: Assemble the full page

**Files:**
- Modify: `src/app/page.tsx` (replace the Task 1 placeholder)
- Create: `src/app/page.test.tsx`

**Interfaces:**
- Consumes: `Nav` (Task 4), `Hero` (Task 5), `About` (Task 6), `Experience` (Task 7), `Skills` (Task 8), `Projects` (Task 9), `EducationAchievements` (Task 10), `Contact`, `Footer` (Task 11).
- Produces: the assembled `Home` page component that Vercel serves at `/`.

- [ ] **Step 1: Write the failing test**

```tsx
// src/app/page.test.tsx
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import Home from "./page";
import { profile } from "@/data/profile";
import { navItems } from "@/lib/nav-items";

describe("Home page", () => {
  it("renders the nav, hero, and every section in order", () => {
    render(<Home />);

    expect(screen.getByRole("heading", { name: profile.name })).toBeInTheDocument();
    navItems.forEach((item) => {
      expect(document.getElementById(item.id)).not.toBeNull();
    });
    expect(document.getElementById("hero")).not.toBeNull();
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx vitest run src/app/page.test.tsx`
Expected: FAIL — the placeholder `Home` from Task 1 does not render the nav or the sections' ids.

- [ ] **Step 3: Replace `src/app/page.tsx`**

```tsx
import { Nav } from "@/components/ui/Nav";
import { Hero } from "@/components/sections/Hero";
import { About } from "@/components/sections/About";
import { Experience } from "@/components/sections/Experience";
import { Skills } from "@/components/sections/Skills";
import { Projects } from "@/components/sections/Projects";
import { EducationAchievements } from "@/components/sections/EducationAchievements";
import { Contact } from "@/components/sections/Contact";
import { Footer } from "@/components/sections/Footer";

export default function Home() {
  return (
    <>
      <Nav />
      <main>
        <Hero />
        <About />
        <Experience />
        <Skills />
        <Projects />
        <EducationAchievements />
        <Contact />
      </main>
      <Footer />
    </>
  );
}
```

- [ ] **Step 4: Run it to verify it passes**

Run: `npx vitest run src/app/page.test.tsx`
Expected: PASS (1 test)

- [ ] **Step 5: Run the full test suite**

Run: `npm test`
Expected: PASS (33 tests across 20 files)

- [ ] **Step 6: Verify the production build**

Run: `npm run build`
Expected: build completes with no errors.

- [ ] **Step 7: Manually check the site in a browser**

Run: `npm run dev`, then open `http://localhost:3000` in a browser (desktop and a mobile viewport). Confirm:
- All eight sections render in order and anchor nav links scroll to the right section with the active link highlighted.
- The hero role text rotates every ~2.8s.
- Section reveal animations trigger on scroll and project/experience cards show the hover glow.
- The mobile hamburger menu opens/closes and its links work.
- The contact form's required-field validation works (browser-native `required` prompts).
- Keyboard-only navigation: `Tab` through the nav links, mobile menu button, project/social links, and the contact form fields in a sensible order, with a visible focus outline at each stop.
- Text stays readable against the near-black background at every text color used (`text-ink`, `text-ink-muted`, `text-accent`) — no low-contrast combinations.

Stop the dev server (Ctrl+C) once confirmed.

- [ ] **Step 8: Commit**

```bash
cd "/w/Github/portfolio"
git add src/app/page.tsx src/app/page.test.tsx
git commit -m "Assemble full portfolio page from all sections"
```

---

## Task 13: Deployment prep — README and Vercel connection

**Files:**
- Modify: `README.md` (replace the Create React App boilerplate)

**Interfaces:**
- Consumes: nothing — documentation only.
- Produces: none (terminal task).

- [ ] **Step 1: Replace `README.md`**

```markdown
# Sainarayan Rajasekaran — Portfolio

A personal portfolio built with Next.js (App Router), TypeScript, Tailwind CSS v4,
and Framer Motion.

## Local development

\`\`\`bash
npm install
npm run dev
\`\`\`

Open http://localhost:3000.

## Testing

\`\`\`bash
npm test
\`\`\`

## Content

All site copy lives in typed data modules under `src/data/` — edit those files to
update experience, skills, projects, education, or achievements without touching
component code.

## Contact form

The contact form in `src/components/sections/Contact.tsx` posts to Formspree.
To activate it:

1. Create a free account at https://formspree.io and add a new form.
2. Copy the form endpoint (`https://formspree.io/f/xxxxxxxx`).
3. Replace `FORMSPREE_ENDPOINT` in `src/components/sections/Contact.tsx` with
   that URL.
4. Commit and push — Vercel redeploys automatically.

## Deployment (Vercel, free tier)

1. Go to https://vercel.com and sign in with your GitHub account.
2. Click "Add New… → Project" and import `RSainarayan/portfolio`.
3. Vercel auto-detects Next.js — leave the default build settings
   (`npm run build`, output directory auto-detected).
4. Click "Deploy". Every push to `main` redeploys automatically; every pull
   request gets its own preview URL.
5. Optional: add a custom domain under Project Settings → Domains.
\`\`\`
```

- [ ] **Step 2: Verify the production build one more time**

Run: `npm run build`
Expected: build completes with no errors.

- [ ] **Step 3: Commit**

```bash
cd "/w/Github/portfolio"
git add README.md
git commit -m "Replace CRA README with Next.js setup and Vercel deployment instructions"
```

- [ ] **Step 4: Push to GitHub (ask the repo owner for explicit confirmation before running this)**

```bash
cd "/w/Github/portfolio"
git push origin main
```

- [ ] **Step 5: Connect the repo to Vercel**

This step must be done by Sainarayan directly (it requires signing into a
Vercel account) — follow the "Deployment (Vercel, free tier)" steps written
into `README.md` in Step 1 above.
