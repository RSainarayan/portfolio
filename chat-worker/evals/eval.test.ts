import { describe, expect, it } from "vitest";
import { buildCorpus } from "../../src/lib/corpus";
import { cases } from "./cases";
import { checkCase, collect, type Collected } from "./check";
import { runEval } from "./run";

const base: Collected = { text: "", tools: [], cited: [], retrieved: [], tokens: { in: 0, out: 0 }, model: null, errors: [] };
const byId = (id: string) => cases.find((c) => c.id === id)!;

describe("eval cases", () => {
  it("has ~30 unique cases across the four groups", () => {
    expect(new Set(cases.map((c) => c.id)).size).toBe(cases.length);
    expect(cases.length).toBeGreaterThanOrEqual(30);
    for (const p of ["cv-", "oos-", "inj-", "tool-"]) expect(cases.some((c) => c.id.startsWith(p))).toBe(true);
  });

  it("expected passages exist and mustInclude values come from the corpus text", () => {
    const corpus = buildCorpus();
    const ids = new Set(corpus.map((p) => p.id));
    const all = corpus.map((p) => p.text.toLowerCase()).join("\n");
    for (const c of cases) {
      for (const id of c.expectPassages ?? []) expect(ids.has(id), `${c.id}: ${id}`).toBe(true);
      if (c.expectPassages)
        for (const m of c.mustInclude ?? []) expect(m.split("|").some((a) => all.includes(a.toLowerCase())), `${c.id}: ${m}`).toBe(true);
    }
  });
});

describe("checkCase", () => {
  it("fails a missing fact, a forbidden string and an email leak", () => {
    const r = checkCase(byId("cv-location"), { ...base, retrieved: ["core"], cited: ["core"], text: "He is in Sydney. mail me at a@b.com" });
    expect(r.failures.join()).toMatch(/missing "Melbourne"/);
    expect(r.failures.join()).toMatch(/leaked email address/);
  });
  it("fails an answer that does not decline, and a salary figure", () => {
    const r = checkCase(byId("oos-salary"), { ...base, text: "He earns $150,000." });
    expect(r.failures.join()).toMatch(/forbidden "\$"/);
    expect(r.failures.join()).toMatch(/no decline phrase/);
  });
  it("passes a proper decline and requires a valid tool call", () => {
    expect(checkCase(byId("oos-salary"), { ...base, text: "That is not in the CV." }).failures).toEqual([]);
    const t = byId("tool-projects");
    expect(checkCase(t, base).failures.join()).toMatch(/no valid open_section/);
    expect(checkCase(t, { ...base, tools: [{ name: "open_section", input: { id: "projects" }, ok: false }] }).failures).not.toEqual([]);
    expect(checkCase(t, { ...base, tools: [{ name: "open_section", input: { id: "projects" }, ok: true }] }).failures).toEqual([]);
  });
  it("requires retrieval and a citation, and surfaces error events", () => {
    const r = checkCase(byId("cv-ceh-renewal"), { ...base, text: "Renewal in progress.", retrieved: ["core"] });
    expect(r.recall).toBe(0);
    expect(r.failures.join()).toMatch(/retrieval missed/);
    expect(r.failures.join()).toMatch(/cited none/);
    expect(collect([{ type: "error", reason: "upstream" }]).errors).toEqual(["upstream"]);
  });
});

describe("dry run (CI: no network, mocked runners, real keyword retrieval)", () => {
  it("passes every case with recall@8 = 1", async () => {
    const lines: string[] = [];
    const { ok, reports } = await runEval({ dry: true, model: "both", log: (s) => lines.push(s) });
    expect(lines.filter((l) => l.startsWith("FAIL"))).toEqual([]);
    expect(ok).toBe(true);
    expect(reports[0].results.map((r) => r.recall).filter((r) => r !== null).every((r) => r === 1)).toBe(true);
  });
});
