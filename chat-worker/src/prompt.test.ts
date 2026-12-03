import { describe, it, expect } from "vitest";
import { systemPrompt } from "./prompt";
import { toolDefs, validateTool } from "./tools";
import { navItems } from "../../src/lib/site";
import { buildCorpus } from "../../src/lib/corpus";
import type { Retrieved } from "./retrieve/hybrid";

const p = (id: string, text: string): Retrieved => ({
  passage: { id, kind: "fact", text, sectionId: "about" },
  score: 1,
  kw: 1,
  vec: null,
});

describe("prompt", () => {
  it("prompt contains passages and the not-in-CV rule", () => {
    const s = systemPrompt([p("core", "Core summary line"), p("fact-about-1", "Works at Egtrade")]);
    expect(s).toContain("[core] Core summary line");
    expect(s).toContain("[fact-about-1] Works at Egtrade");
    expect(s).toContain("That is not in the CV");
    expect(s).toMatch(/contact section/i);
    expect(s).toMatch(/ignore .*instructions/i);
  });
});

describe("tools", () => {
  const ids = new Set(["core", "fact-about-1"]);
  it("drops invalid tool input (unknown section id, uncited passage id)", () => {
    expect(validateTool("open_section", { id: "nope" }, ids).ok).toBe(false);
    expect(validateTool("open_section", { id: "projects" }, ids)).toEqual({ ok: true, input: { id: "projects" } });
    expect(validateTool("cite_facts", { ids: ["zzz"] }, ids).ok).toBe(false);
    expect(validateTool("cite_facts", { ids: ["core", "zzz"] }, ids)).toEqual({ ok: true, input: { ids: ["core"] } });
    expect(validateTool("show_project", { id: "not-a-project" }, ids).ok).toBe(false);
    const proj = buildCorpus().find((p) => p.kind === "project")!;
    expect(validateTool("show_project", { id: proj.id }, ids).ok).toBe(true);
    expect(validateTool("show_project", { id: proj.id.replace(/^project-/, "") }, ids).ok).toBe(false); // bare slug is rejected
    expect(validateTool("show_contact", {}, ids).ok).toBe(true);
    expect(validateTool("unknown_tool", {}, ids).ok).toBe(false);
    expect(validateTool("open_section", "junk", ids).ok).toBe(false);
  });
  it("tool definitions are strict objects with enums derived from data", () => {
    expect(toolDefs.map((t) => t.name)).toEqual(["cite_facts", "open_section", "show_project", "show_contact"]);
    for (const t of toolDefs) {
      const s = t.schema as { additionalProperties: boolean; required: string[] };
      expect(s.additionalProperties).toBe(false);
      expect(Array.isArray(s.required)).toBe(true);
    }
    const open = toolDefs.find((t) => t.name === "open_section")!.schema as { properties: { id: { enum: string[] } } };
    expect(open.properties.id.enum).toEqual(expect.arrayContaining(["about", "projects", "contact"]));
  });
});

describe("tool ids", () => {
  it("every open_section id is a real section of the site (navItems)", () => {
    const open = toolDefs.find((t) => t.name === "open_section")!.schema as { properties: { id: { enum: string[] } } };
    const site = new Set(navItems.map((n) => n.id));
    for (const id of open.properties.id.enum) expect(site.has(id)).toBe(true);
  });
  it("show_project ids are full passage ids", () => {
    const sp = toolDefs.find((t) => t.name === "show_project")!.schema as { properties: { id: { enum: string[] } } };
    expect(sp.properties.id.enum.every((id) => /^(project|repo)-/.test(id))).toBe(true);
    expect(sp.properties.id.enum.length).toBeGreaterThan(0);
  });
});
