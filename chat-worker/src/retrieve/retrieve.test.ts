import { describe, it, expect } from "vitest";
import { buildCorpusFrom, CORE_ID, type Passage } from "../../../src/lib/corpus";
import { bm25Search } from "./bm25";
import { retrieve, type Embedder } from "./hybrid";

const realCorpus = (): Passage[] =>
  buildCorpusFrom({ github: { repos: [], commits: null, generatedAt: null } });

const mk = (id: string, text: string): Passage => ({ id, kind: "fact", text, sectionId: "x" });
const small: Passage[] = [
  mk(CORE_ID, "Core summary of the person."),
  mk("a", "alpha beta gamma"),
  mk("b", "beta delta"),
  mk("c", "epsilon zeta"),
];

describe("retrieval", () => {
  it('bm25 ranks Egtrade passage first for "where has he worked"', () => {
    const corpus = realCorpus();
    const hits = bm25Search(corpus, "where has he worked", 5);
    expect(hits.length).toBeGreaterThan(0);
    const top = corpus.find((p) => p.id === hits[0].id)!;
    expect(top.text).toContain("Egtrade");
    expect(top.sectionId).toBe("experience");
  });

  it("always includes core", async () => {
    const out = await retrieve("epsilon", small, null);
    expect(out[0].passage.id).toBe(CORE_ID);
    // core is added even when neither list returned it
    expect(out[0].kw).toBeNull();
    expect(out[0].vec).toBeNull();
    expect(out.map((r) => r.passage.id)).toContain("c");
  });

  it("returns at most k+1 (core extra)", async () => {
    const many = [small[0], ...Array.from({ length: 20 }, (_, i) => mk(`p${i}`, "shared token"))];
    const out = await retrieve("shared token", many, null, 5);
    expect(out).toHaveLength(6);
    expect(out[0].passage.id).toBe(CORE_ID);
    expect((await retrieve("shared token", many, null)).length).toBe(9);
  });

  it("asks the embedder for at most 50 matches (Vectorize topK cap with metadata)", async () => {
    const asked: number[] = [];
    const big = Array.from({ length: 80 }, (_, i) => mk(`p${i}`, `word${i}`));
    await retrieve("word1", big, { search: async (_q, k) => (asked.push(k), []) });
    await retrieve("beta", small, { search: async (_q, k) => (asked.push(k), []) });
    expect(asked).toEqual([50, 4]);
  });

  it("embedder failure falls back to keyword only", async () => {
    const boom: Embedder = { search: async () => { throw new Error("down"); } };
    const out = await retrieve("beta", small, boom);
    expect(out.map((r) => r.passage.id)).toEqual([CORE_ID, "b", "a"]);
    expect(out.every((r) => r.vec === null)).toBe(true);
    const nothing = await retrieve("beta", small, { search: async () => { throw "x"; } });
    expect(nothing.length).toBe(3);
  });

  it("RRF merges both lists deterministically", async () => {
    const emb: Embedder = {
      search: async () => [
        { id: "c", score: 0.9 },
        { id: "a", score: 0.8 },
        { id: "ghost", score: 0.7 }, // not in corpus: ignored
      ],
    };
    // keyword list for "beta": b (shorter) rank1, a rank2
    const run = () => retrieve("beta", small, emb);
    const out = await run();
    expect(out.map((r) => r.passage.id)).toEqual([CORE_ID, "a", "b", "c"]);
    const byId = Object.fromEntries(out.map((r) => [r.passage.id, r]));
    expect(byId.a.score).toBeCloseTo(1 / 62 + 1 / 62, 10); // kw rank2 + vec rank2
    expect(byId.c.score).toBeCloseTo(1 / 61, 10);
    expect(byId.b.score).toBeCloseTo(1 / 61, 10);
    expect(byId.c.kw).toBeNull();
    expect(byId.c.vec).toBe(0.9);
    expect(byId.b.vec).toBeNull();
    expect(byId.b.kw).toBeGreaterThan(0);
    // b and c tie on score; the tie breaks by passage id, so b precedes c
    expect(await run()).toEqual(out);
  });
});
