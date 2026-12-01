export interface Project {
  slug: string;
  title: string;
  summary: string;
  tech: string[];
  highlights?: string[];
  href?: string;
}

export const projects: Project[] = [
  {
    slug: "fisher-app",
    title: "Fisher App",
    summary: "A real-time GPS coastal safety app.",
    tech: [],
    highlights: [
      "1st Place, Smart India Hackathon 2023 (Government of India)",
      "Government of India registered software copyright (Reg. No. SW-16663/2023)",
    ],
  },
  {
    slug: "redback",
    title: "Redback Operations",
    summary: "Deployment Team Lead for a team project working with Garmin smartwatch data.",
    tech: ["Garmin smartwatch"],
  },
  {
    slug: "portfolio",
    title: "This portfolio",
    summary:
      "Typed, tested Next.js site built with a multi-agent AI workflow and deployed by GitHub Actions.",
    tech: ["Next.js", "TypeScript", "Tailwind CSS", "Vitest", "Playwright"],
    href: "https://github.com/RSainarayan/portfolio",
  },
];
