import { describe, it, expect } from "vitest";
import { buildNdjson, insertCommand } from "./index-corpus";
import type { Passage } from "../../src/lib/corpus";

const corpus: Passage[] = [
  { id: "core", kind: "core", text: "SECRET-TEXT one", sectionId: "about" },
  { id: "fact-x-1", kind: "fact", text: "two", sectionId: "x" },
];

describe("index-corpus", () => {
  it("builds NDJSON with id, values and kind/sectionId metadata only", async () => {
    const embed = async (t: string[]) => t.map(() => new Array(384).fill(0.5));
    const lines = (await buildNdjson(corpus, embed)).trim().split("\n").map((l) => JSON.parse(l));
    expect(lines).toHaveLength(2);
    expect(lines[0].id).toBe("core");
    expect(lines[0].values).toHaveLength(384);
    expect(lines[0].metadata).toEqual({ kind: "core", sectionId: "about" });
    expect(JSON.stringify(lines)).not.toContain("SECRET-TEXT");
  });

  it("rejects wrong-dimension vectors", async () => {
    await expect(buildNdjson(corpus, async (t) => t.map(() => [1, 2]))).rejects.toThrow(/384/);
  });

  it("prints the wrangler command", () => {
    expect(insertCommand("v.ndjson")).toBe("npx wrangler vectorize upsert portfolio-cv --file=v.ndjson");
  });
});
