import { describe, it, expect } from "vitest";
import { vectorizeEmbedder, EMBEDDING_MODEL } from "./vector";

describe("vectorizeEmbedder", () => {
  it("embeds the query and maps Vectorize matches to {id, score}", async () => {
    const calls: unknown[] = [];
    const ai = {
      run: async (model: string, input: { text: string[] }) => {
        calls.push([model, input]);
        return { data: [[0.1, 0.2, 0.3]] };
      },
    };
    const index = {
      query: async (v: number[], o: { topK: number }) => {
        calls.push([v, o]);
        return { matches: [{ id: "a", score: 0.9, metadata: {} }, { id: "b", score: 0.5 }] };
      },
    };
    const out = await vectorizeEmbedder(ai, index).search("hello", 4);
    expect(out).toEqual([{ id: "a", score: 0.9 }, { id: "b", score: 0.5 }]);
    expect(calls).toEqual([[EMBEDDING_MODEL, { text: ["hello"] }], [[0.1, 0.2, 0.3], { topK: 4 }]]);
  });

  it("rejects when the AI response has no embedding", async () => {
    const e = vectorizeEmbedder({ run: async () => ({}) }, { query: async () => ({ matches: [] }) });
    await expect(e.search("x", 1)).rejects.toThrow();
  });
});
