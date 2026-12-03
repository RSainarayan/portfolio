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
  description: string | null;
  languages: string[];
  topics: string[];
  url: string;
}
export interface GithubCommits {
  total: number;
  perRepo: Record<string, number>;
  firstDate: string;
  lastDate: string;
  topLanguages: string[];
}
export interface GithubData {
  repos: GithubRepo[];
  commits: GithubCommits | null;
  generatedAt: string | null;
}
/** Everything the corpus is built from. `profile.email` is deliberately not read. */
export interface CorpusData {
  github: GithubData;
}

const isStrArr = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every((x) => typeof x === "string");

function isRepo(r: unknown): r is GithubRepo {
  if (typeof r !== "object" || r === null) return false;
  const o = r as Record<string, unknown>;
  return (
    typeof o.name === "string" &&
    (o.description === null || typeof o.description === "string") &&
    isStrArr(o.languages) &&
    isStrArr(o.topics) &&
    typeof o.url === "string"
  );
}

function isCommits(c: unknown): c is GithubCommits {
  if (typeof c !== "object" || c === null) return false;
  const o = c as Record<string, unknown>;
  return (
    typeof o.total === "number" &&
    typeof o.perRepo === "object" &&
    o.perRepo !== null &&
    typeof o.firstDate === "string" &&
    typeof o.lastDate === "string" &&
    isStrArr(o.topLanguages)
  );
}

export function parseGithubData(raw: unknown): GithubData {
  const o = raw as Record<string, unknown> | null;
  if (
    typeof o !== "object" ||
    o === null ||
    !Array.isArray(o.repos) ||
    !o.repos.every(isRepo) ||
    !(o.commits === null || isCommits(o.commits)) ||
    !(o.generatedAt === null || typeof o.generatedAt === "string")
  ) {
    throw new Error("github.generated.json is malformed (expected GithubData shape)");
  }
  return o as unknown as GithubData;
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
      text: [
        r.description ? `${r.name}: ${r.description.replace(/\.$/, "")}.` : `${r.name}.`,
        r.languages.length ? `Languages: ${list(r.languages)}.` : "",
        r.topics.length ? `Topics: ${list(r.topics)}.` : "",
        r.url,
      ]
        .filter(Boolean)
        .join(" "),
    }),
  );

  const c = data.github.commits;
  if (c) {
    const langs = c.topLanguages.length ? `; most-used languages: ${list(c.topLanguages)}` : "";
    out.push({
      id: "commits",
      kind: "commits",
      sectionId: "projects",
      text: `GitHub activity: ${c.total} commits across approved public repositories between ${c.firstDate} and ${c.lastDate}${langs}.`,
    });
  }

  return out;
}

export function buildCorpus(): Passage[] {
  return buildCorpusFrom({ github: parseGithubData(githubGenerated) });
}
