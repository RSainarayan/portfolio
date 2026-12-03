import { buildCorpus } from "../../src/lib/corpus";

const corpus = buildCorpus();
const uniq = (xs: string[]) => [...new Set(xs)];

// Enums come from the corpus, so they follow the data. `contact` is a page
// section but has no passage of its own.
const passageIds = uniq(corpus.map((p) => p.id));
const sectionIds = uniq([...corpus.map((p) => p.sectionId), "contact"]);
// Full passage ids (`project-<slug>`, `repo-<name>`) so a project and a repo can never collide.
const projectIds = uniq(corpus.filter((p) => p.kind === "project" || p.kind === "repo").map((p) => p.id));

export type ToolName = "cite_facts" | "open_section" | "show_project" | "show_contact";

const obj = (properties: Record<string, unknown>) => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});

export const toolDefs: { name: ToolName; description: string; schema: object }[] = [
  {
    name: "cite_facts",
    description: "Report the ids of the facts the answer relies on. Call after writing the answer.",
    schema: obj({ ids: { type: "array", items: { type: "string", enum: passageIds } } }),
  },
  {
    name: "open_section",
    description: "Scroll the page to a section of the site.",
    schema: obj({ id: { type: "string", enum: sectionIds } }),
  },
  {
    name: "show_project",
    description: "Highlight one project or repository on the page.",
    schema: obj({ id: { type: "string", enum: projectIds } }),
  },
  {
    name: "show_contact",
    description: "Show the contact links (email, LinkedIn, GitHub).",
    schema: obj({}),
  },
];

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Server-side check of a model tool call. `ok: false` means "ignored" in the trace. */
export function validateTool(
  name: string,
  input: unknown,
  retrievedIds: Set<string>,
): { ok: boolean; input?: unknown } {
  if (!isRecord(input)) return { ok: false };
  switch (name) {
    case "cite_facts": {
      if (!Array.isArray(input.ids)) return { ok: false };
      const ids = uniq(input.ids.filter((x): x is string => typeof x === "string" && retrievedIds.has(x)));
      return ids.length ? { ok: true, input: { ids } } : { ok: false };
    }
    case "open_section":
      return typeof input.id === "string" && sectionIds.includes(input.id) ? { ok: true, input: { id: input.id } } : { ok: false };
    case "show_project":
      return typeof input.id === "string" && projectIds.includes(input.id) ? { ok: true, input: { id: input.id } } : { ok: false };
    case "show_contact":
      return { ok: true, input: {} };
    default:
      return { ok: false };
  }
}
