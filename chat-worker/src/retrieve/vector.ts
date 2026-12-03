import type { Embedder } from "./hybrid";

/** Workers AI embedding model. 384 dimensions: the Vectorize index must match. */
export const EMBEDDING_MODEL = "@cf/baai/bge-small-en-v1.5";
export const EMBEDDING_DIMENSIONS = 384;

export interface AiLike {
  run(model: string, input: { text: string[] }): Promise<{ data?: number[][] }>;
}
export interface VectorIndexLike {
  query(
    vector: number[],
    options: { topK: number },
  ): Promise<{ matches: { id: string; score: number }[] }>;
}

/** Embeds the query with Workers AI and searches the Vectorize index. */
export function vectorizeEmbedder(ai: AiLike, index: VectorIndexLike): Embedder {
  return {
    async search(q, k) {
      const res = await ai.run(EMBEDDING_MODEL, { text: [q] });
      const vec = res.data?.[0];
      if (!vec || vec.length === 0) throw new Error("embedding missing from AI response");
      const { matches } = await index.query(vec, { topK: k });
      return matches.map((m) => ({ id: m.id, score: m.score }));
    },
  };
}
