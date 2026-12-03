import type { Passage } from "../../../src/lib/corpus";

const K1 = 1.2;
const B = 0.75;

const STOPWORDS = new Set(
  "a an and are as at be by did do does for from has have he her his how i in is it its me my of on or she that the their they this to was were what when where which who why with you your".split(" "),
);

// Lexical gap: a question about "work"/"jobs" shares no word with the CV's
// "Experience — …" passages. Map those intent words to the CV's own term.
const QUERY_EXPANSIONS: Record<string, string> = {
  work: "experience",
  worked: "experience",
  working: "experience",
  job: "experience",
  jobs: "experience",
  employer: "experience",
  employed: "experience",
  career: "experience",
};

/**
 * Light, deterministic plural normalisation, applied to documents and queries alike:
 * drop one trailing "s" from tokens of 4+ characters, except "ss", "us" and "is" endings
 * ("awards" -> "award"; "class", "status", "analysis" and 3-letter tokens like "aws" are kept).
 */
export function stem(t: string): string {
  return t.length >= 4 && t.endsWith("s") && !/(ss|us|is)$/.test(t) ? t.slice(0, -1) : t;
}

export function tokenize(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((t) => !STOPWORDS.has(t)).map(stem);
}

function queryTokens(q: string): string[] {
  const out = new Set<string>();
  for (const t of tokenize(q)) {
    out.add(t);
    const e = QUERY_EXPANSIONS[t];
    if (e) out.add(e);
  }
  return [...out];
}

/** Okapi BM25 (k1=1.2, b=0.75). Zero-score passages are omitted; ties break by id. */
export function bm25Search(corpus: Passage[], q: string, k: number): { id: string; score: number }[] {
  const terms = queryTokens(q);
  if (!terms.length || !corpus.length) return [];
  const docs = corpus.map((p) => {
    const tf = new Map<string, number>();
    const toks = tokenize(p.text);
    for (const t of toks) tf.set(t, (tf.get(t) ?? 0) + 1);
    return { id: p.id, tf, len: toks.length };
  });
  const avgLen = docs.reduce((s, d) => s + d.len, 0) / docs.length || 1;
  const N = docs.length;
  const scored: { id: string; score: number }[] = [];
  for (const d of docs) {
    let score = 0;
    for (const t of terms) {
      const f = d.tf.get(t);
      if (!f) continue;
      const n = docs.reduce((c, x) => c + (x.tf.has(t) ? 1 : 0), 0);
      const idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));
      score += (idf * f * (K1 + 1)) / (f + K1 * (1 - B + (B * d.len) / avgLen));
    }
    if (score > 0) scored.push({ id: d.id, score });
  }
  scored.sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return scored.slice(0, Math.max(0, k));
}
