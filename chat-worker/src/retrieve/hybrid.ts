import { CORE_ID, type Passage } from "../../../src/lib/corpus";
import { bm25Search } from "./bm25";

export interface Embedder {
  search(q: string, k: number): Promise<{ id: string; score: number }[]>;
}

export interface Retrieved {
  passage: Passage;
  score: number;
  kw: number | null;
  vec: number | null;
}

const RRF_K = 60;

/**
 * Hybrid retrieval: BM25 + vector search fused by reciprocal-rank fusion.
 * `core` is always first (even if neither list returned it), then the top k
 * fused passages, so at most k+1 items. An absent or failing embedder means
 * keyword-only; this never throws because of the embedder.
 */
export async function retrieve(
  q: string,
  corpus: Passage[],
  embedder: Embedder | null,
  k = 8,
): Promise<Retrieved[]> {
  const byId = new Map(corpus.map((p) => [p.id, p]));
  const pool = corpus.length;

  const kwList = bm25Search(corpus, q, pool);
  let vecList: { id: string; score: number }[] = [];
  if (embedder) {
    try {
      vecList = (await embedder.search(q, Math.min(pool, 50))).filter((m) => byId.has(m.id));
    } catch {
      vecList = [];
    }
  }

  const acc = new Map<string, Retrieved>();
  const entry = (id: string): Retrieved => {
    let e = acc.get(id);
    if (!e) {
      e = { passage: byId.get(id)!, score: 0, kw: null, vec: null };
      acc.set(id, e);
    }
    return e;
  };
  kwList.forEach((m, i) => {
    const e = entry(m.id);
    e.kw = m.score;
    e.score += 1 / (RRF_K + i + 1);
  });
  const seen = new Set<string>();
  for (const m of vecList) {
    if (seen.has(m.id)) continue;
    const e = entry(m.id);
    e.vec = m.score;
    e.score += 1 / (RRF_K + seen.size + 1);
    seen.add(m.id);
  }

  const rest = [...acc.values()]
    .filter((r) => r.passage.id !== CORE_ID)
    .sort((a, b) => b.score - a.score || (a.passage.id < b.passage.id ? -1 : a.passage.id > b.passage.id ? 1 : 0))
    .slice(0, Math.max(0, k));

  const core = acc.get(CORE_ID) ?? (byId.has(CORE_ID) ? entry(CORE_ID) : null);
  return core ? [core, ...rest] : rest;
}
