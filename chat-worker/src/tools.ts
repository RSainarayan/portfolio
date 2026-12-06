import type { FitItem, FitStatus } from "../../src/lib/chatProtocol";
import { buildCorpus } from "../../src/lib/corpus";

const corpus = buildCorpus();
const uniq = (xs: string[]) => [...new Set(xs)];

// Enums come from the corpus, so they follow the data. `contact` is a page
// section but has no passage of its own.
const passageIds = uniq(corpus.map((p) => p.id));
const sectionIds = uniq([...corpus.map((p) => p.sectionId), "contact"]);
// Full passage ids (`project-<slug>`, `repo-<name>`) so a project and a repo can never collide.
const projectIds = uniq(corpus.filter((p) => p.kind === "project" || p.kind === "repo").map((p) => p.id));

export type ToolName = "cite_facts" | "open_section" | "show_project" | "show_contact" | "report_fit";

const MAX_FIT_ITEMS = 8;
const MAX_REQUIREMENT = 200;

const obj = (properties: Record<string, unknown>) => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});

type ToolDef = { name: ToolName; description: string; schema: object };

const baseTools: ToolDef[] = [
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

const reportFit: ToolDef = {
  name: "report_fit",
  description: "Report how the job description's key requirements match the facts. Call once, with at most 8 items.",
  schema: obj({
    items: {
      type: "array",
      items: obj({
        requirement: { type: "string" },
        status: { type: "string", enum: ["matched", "partial", "none"] },
        evidence: { type: "array", items: { type: "string" } }, // ids are checked in validateTool, not by the schema
      }),
    },
  }),
};

/** The normal tools, plus report_fit when the request carries a job description. */
export function toolsFor(fit: boolean): ToolDef[] {
  return fit ? [...baseTools, reportFit] : baseTools;
}

export const toolDefs: ToolDef[] = toolsFor(false);

const STATUSES: readonly string[] = ["matched", "partial", "none"];

function cleanFitItems(raw: unknown[], retrievedIds: Set<string>): FitItem[] {
  const out: FitItem[] = [];
  for (const it of raw) {
    if (out.length >= MAX_FIT_ITEMS) break;
    if (!isRecord(it) || typeof it.requirement !== "string" || typeof it.status !== "string" || !STATUSES.includes(it.status)) continue;
    const requirement = it.requirement.trim().slice(0, MAX_REQUIREMENT).trim();
    if (!requirement) continue;
    const evidence = Array.isArray(it.evidence)
      ? uniq(it.evidence.filter((x): x is string => typeof x === "string" && retrievedIds.has(x)))
      : [];
    const status: FitStatus = evidence.length ? (it.status as FitStatus) : "none";
    // A "none" item carries no evidence, whatever the model sent.
    out.push({ requirement, status, evidence: status === "none" ? [] : evidence });
  }
  return out;
}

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
    case "report_fit":
      return Array.isArray(input.items) ? { ok: true, input: { items: cleanFitItems(input.items, retrievedIds) } } : { ok: false };
    default:
      return { ok: false };
  }
}
