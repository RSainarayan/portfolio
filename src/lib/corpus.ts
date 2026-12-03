// Retrieval corpus built from the CV data. Imported by the chat worker via a
// relative path, so: relative imports only, no `@/` alias, no React.
import { profile } from "../data/profile";
import { aiWork } from "../data/aiWork";
import { experience } from "../data/experience";
import { projects } from "../data/projects";
import { skills } from "../data/skills";
import { degrees, certifications, awards, type Credential } from "../data/education";
import githubGenerated from "../data/github.generated.json";

export type PassageKind = "core" | "fact" | "project" | "repo" | "commits";
export interface Passage {
  id: string;
  kind: PassageKind;
  text: string;
  sectionId: string;
}

export interface GithubRepo {
  name: string;
  description: string;
  languages: string[];
  topics: string[];
  url: string;
}
export interface GithubData {
  repos: GithubRepo[];
  commits: { total: number; windowDays?: number } | null;
  generatedAt: string | null;
}
/** Everything the corpus is built from. `profile.email` is deliberately not read. */
export interface CorpusData {
  github: GithubData;
}

export const CORE_ID = "core";

const list = (items: string[]) => items.join(", ");

function credential(label: string, c: Credential): string {
  const parts = [`${label} — ${c.title}, ${c.org}`];
  if (c.period) parts.push(c.period);
  if (c.detail) parts.push(c.detail);
  return parts.join(". ") + ".";
}

export function buildCorpusFrom(data: CorpusData): Passage[] {
  const out: Passage[] = [];
  const counters: Record<string, number> = {};
  const fact = (sectionId: string, text: string) => {
    counters[sectionId] = (counters[sectionId] ?? 0) + 1;
    out.push({ id: `fact-${sectionId}-${counters[sectionId]}`, kind: "fact", text, sectionId });
  };

  const job = experience[0];
  out.push({
    id: CORE_ID,
    kind: "core",
    sectionId: "about",
    text: `${profile.name} — ${profile.headline}. Current role: ${job.role} at ${job.company} (${job.period}). Availability: ${profile.availability}. Location: ${profile.location}. Main stack: ${list(profile.primaryStack)}. GitHub: ${profile.links.github}. LinkedIn: ${profile.links.linkedin}.`,
  });

  profile.about.forEach((p) => fact("about", p));

  aiWork.forEach((a) =>
    fact("ai-work", `AI work — ${a.title}: ${a.summary} Tech: ${list(a.tech)}.`),
  );

  experience.forEach((j) => {
    fact("experience", `Experience — ${j.role} at ${j.company}, ${j.period}. ${j.stints.map((s) => `${s.title} (${s.place}, ${s.period})`).join("; ")}.`);
    j.bullets.forEach((b) => fact("experience", `Experience at ${j.company} — ${b}`));
  });

  skills.forEach((g) => fact("skills", `Skills — ${g.name}: ${list(g.items)}.`));

  degrees.forEach((c) => fact("education", credential("Education", c)));
  certifications.forEach((c) => fact("education", credential("Certification", c)));
  awards.forEach((c) => fact("education", credential("Award", c)));

  projects.forEach((p) => {
    const bits = [`Project — ${p.title}: ${p.summary}`];
    if (p.tech.length) bits.push(`Tech: ${list(p.tech)}.`);
    if (p.highlights?.length) bits.push(`Highlights: ${p.highlights.join("; ")}.`);
    if (p.href) bits.push(p.href);
    out.push({ id: `project-${p.slug}`, kind: "project", text: bits.join(" "), sectionId: "projects" });
  });

  data.github.repos.forEach((r) =>
    out.push({
      id: `repo-${r.name}`,
      kind: "repo",
      sectionId: "projects",
      text: `${r.name}: ${r.description}. Languages: ${list(r.languages)}. Topics: ${list(r.topics)}. ${r.url}`,
    }),
  );

  const c = data.github.commits;
  if (c) {
    const window = c.windowDays ? ` over the last ${c.windowDays} days` : "";
    out.push({
      id: "commits",
      kind: "commits",
      sectionId: "projects",
      text: `GitHub activity — ${c.total} commits${window} across the public repositories.`,
    });
  }

  return out;
}

export function buildCorpus(): Passage[] {
  return buildCorpusFrom({ github: githubGenerated as GithubData });
}
