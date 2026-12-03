import { projects } from "@/data/projects";
import githubGenerated from "@/data/github.generated.json";
import { navItems } from "@/lib/site";
import { parseGithubData, type GithubRepo } from "@/lib/corpus";

const HIGHLIGHT_CLASS = "project-highlight";
const HIGHLIGHT_MS = 4_000;
const sectionIds = new Set(navItems.map((n) => n.id));
let highlightTimer: ReturnType<typeof setTimeout> | undefined;
const slugs = new Set(projects.map((p) => p.slug));

function scrollTo(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView?.({ behavior: calm ? "auto" : "smooth", block: "start" });
}

/** `open_section`: scroll to a known section. Unknown ids are ignored. */
export function openSection(id: unknown) {
  if (typeof id === "string" && sectionIds.has(id)) scrollTo(id);
}

/** `show_project` for `project-<slug>`: scroll to Projects and highlight the card. */
export function showProject(id: unknown) {
  if (typeof id !== "string" || !id.startsWith("project-")) return;
  const slug = id.slice("project-".length);
  if (!slugs.has(slug)) return;
  scrollTo("projects");
  document.querySelectorAll(`.${HIGHLIGHT_CLASS}`).forEach((n) => n.classList.remove(HIGHLIGHT_CLASS));
  const card = document.querySelector(`[data-project="${slug}"]`);
  if (!card) return;
  card.classList.add(HIGHLIGHT_CLASS);
  clearTimeout(highlightTimer);
  highlightTimer = setTimeout(() => card.classList.remove(HIGHLIGHT_CLASS), HIGHLIGHT_MS);
}

/** `show_project` for `repo-<name>`: the repo from the generated data, or null (ignore). */
export function repoFor(id: unknown): GithubRepo | null {
  if (typeof id !== "string" || !id.startsWith("repo-")) return null;
  const name = id.slice("repo-".length);
  return parseGithubData(githubGenerated).repos.find((r) => r.name === name) ?? null;
}
