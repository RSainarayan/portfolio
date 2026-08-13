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
