// Builds the NDJSON for `wrangler vectorize upsert`. It makes NO network calls
// by itself unless run explicitly with Cloudflare credentials (Task 10, owner).
//
// The Vectorize index must match the embedding model (bge-small-en-v1.5 = 384
// dims), created once with:
//   npx wrangler vectorize create portfolio-cv --dimensions=384 --metric=cosine
// Passage text is NOT stored in Vectorize metadata; it stays in the worker bundle.
import { writeFileSync } from "node:fs";
import { buildCorpus, type Passage } from "../../src/lib/corpus";
import { EMBEDDING_DIMENSIONS, EMBEDDING_MODEL } from "../src/retrieve/vector";

export const INDEX_NAME = "portfolio-cv";

export type EmbedFn = (texts: string[]) => Promise<number[][]>;

export async function buildNdjson(corpus: Passage[], embed: EmbedFn): Promise<string> {
  const vectors = await embed(corpus.map((p) => p.text));
  if (vectors.length !== corpus.length) throw new Error("embed returned the wrong number of vectors");
  return (
    corpus
      .map((p, i) => {
        if (vectors[i].length !== EMBEDDING_DIMENSIONS) {
          throw new Error(`vector for ${p.id} has ${vectors[i].length} dims, expected ${EMBEDDING_DIMENSIONS}`);
        }
        return JSON.stringify({
          id: p.id,
          values: vectors[i],
          metadata: { kind: p.kind, sectionId: p.sectionId },
        });
      })
      .join("\n") + "\n"
  );
}

export function insertCommand(file: string): string {
  return `npx wrangler vectorize upsert ${INDEX_NAME} --file=${file}`;
}

/** Workers AI REST embedding, used only when run explicitly with credentials. */
async function cloudflareEmbed(texts: string[]): Promise<number[][]> {
  const account = process.env.CLOUDFLARE_ACCOUNT_ID;
  const token = process.env.CLOUDFLARE_API_TOKEN;
  if (!account || !token) throw new Error("Set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN");
  const res = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${EMBEDDING_MODEL}`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ text: texts }),
    },
  );
  if (!res.ok) throw new Error(`Workers AI embedding failed: HTTP ${res.status}`);
  const json = (await res.json()) as { result?: { data?: number[][] } };
  if (!json.result?.data) throw new Error("Workers AI response had no embeddings");
  return json.result.data;
}

async function main() {
  const out = process.argv[2] ?? "vectors.ndjson";
  const ndjson = await buildNdjson(buildCorpus(), cloudflareEmbed);
  writeFileSync(out, ndjson);
  console.log(`Wrote ${out}. Next, run:\n  ${insertCommand(out)}`);
}

if (process.argv[1] && /index-corpus\.[tj]s$/.test(process.argv[1])) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
