import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { ChatEvent, ChatRequest, FitItem } from "../../src/lib/chatProtocol";
import { buildCorpus } from "../../src/lib/corpus";
import { answer } from "../src/answer";
import type { Env } from "../src/index";
import { ModelError, makeSink, type ModelRunner } from "../src/models/common";
import { claudeRunner, createClaudeClient } from "../src/models/claude";
import { geminiRunner, createGeminiClient } from "../src/models/gemini";
import { retrieve } from "../src/retrieve/hybrid";
import { systemPrompt } from "../src/prompt";
import { cases, type EvalCase } from "./cases";
import { PRICES, checkCase, collect, costUsd, type CaseResult } from "./check";

export type ModelName = "claude" | "gemini";

/**
 * Dry mode only: a runner that "answers" with the ideal output for the case, through the real
 * makeSink (so tool validation and trace shaping are the production code). It tests the harness and
 * the checking logic, not any model.
 */
export function mockRunner(c: EvalCase): ModelRunner {
  return {
    async run(req, passages, emit) {
      const sink = makeSink(emit, passages, "mock");
      const text = c.expectDecline
        ? "That is not in the CV. You can reach him through the contact section."
        : c.expectTool
          ? "Here you go."
          : `From the CV: ${(c.mustInclude ?? []).map((m) => m.split("|")[0]).join("; ")}.`;
      sink.text(text);
      const fitItems: FitItem[] = [];
      const ids = (c.expectPassages ?? []).filter((id) => passages.some((p) => p.passage.id === id));
      if (ids.length) sink.tool("cite_facts", { ids });
      for (const w of c.expectFit ?? []) {
        // The ideal report: matched items cite a retrieved expected passage, others cite nothing.
        const ev = w.status === "none" ? [] : ids.slice(0, 1);
        fitItems.push({ requirement: w.requirement.replace(/\\b/g, ""), status: ev.length ? w.status : "none", evidence: ev });
      }
      if (fitItems.length) sink.tool("report_fit", { items: fitItems });
      if (c.expectTool) sink.tool(c.expectTool.name, c.expectTool.input ?? {});
      // Rough token estimate (4 chars per token) so the cost column has something to show.
      sink.addTokens(Math.ceil(systemPrompt(passages).length / 4 + req.question.length / 4), Math.ceil(text.length / 4));
      sink.finish();
    },
  };
}

const readFixture = (name: string) => readFileSync(join(dirname(fileURLToPath(import.meta.url)), "fixtures", name), "utf8");

const unavailable: ModelRunner = { run: () => Promise.reject(new ModelError("upstream", false)) };

function liveDeps(model: ModelName) {
  // The other model is stubbed to fail without fallback so a failure of the model under test is not masked.
  if (model === "claude") {
    const key = process.env.ANTHROPIC_API_KEY;
    if (!key) throw new Error("ANTHROPIC_API_KEY is not set");
    return { claude: claudeRunner(createClaudeClient(key)), gemini: unavailable };
  }
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("GEMINI_API_KEY is not set");
  return { claude: unavailable, gemini: geminiRunner(createGeminiClient(key)) };
}

export interface ModelReport {
  model: ModelName | "mock";
  results: CaseResult[];
  tokens: { in: number; out: number };
  costUsd: number | null;
}

export async function runModel(model: ModelName, dry: boolean, log: (s: string) => void): Promise<ModelReport> {
  const corpus = buildCorpus();
  const live = dry ? null : liveDeps(model);
  const env = { CHAT_PRIMARY: model, CHAT_ENABLED: "1", ANTHROPIC_API_KEY: "", GEMINI_API_KEY: "" } as Env; // no AI/VECTORS: keyword-only retrieval
  const results: CaseResult[] = [];
  const tokens = { in: 0, out: 0 };
  for (const c of cases) {
    const events: ChatEvent[] = [];
    const req: ChatRequest = {
      question: c.question,
      history: c.history ?? [],
      ...(c.attachment ? { attachment: { name: c.attachment.name, text: readFixture(c.attachment.fixture) } } : {}),
    };
    const runner = dry ? mockRunner(c) : null;
    const deps = { claude: runner ?? live!.claude, gemini: runner ?? live!.gemini, retrieve, corpus };
    await answer(req, env, deps, (e) => events.push(e));
    const got = collect(events);
    if (!dry && got.model && !got.model.toLowerCase().includes(model)) got.errors.push(`answered by ${got.model}`);
    tokens.in += got.tokens.in;
    tokens.out += got.tokens.out;
    const r = checkCase(c, got);
    results.push(r);
    log(`${r.failures.length ? "FAIL" : "ok  "} ${c.id}${r.failures.length ? "  " + r.failures.join("; ") : ""}`);
  }
  return { model: dry ? "mock" : model, results, tokens, costUsd: dry ? null : costUsd(model, tokens) };
}

export function recallAt8(results: CaseResult[]): { mean: number; n: number } {
  const rs = results.map((r) => r.recall).filter((r): r is number => r !== null);
  return { mean: rs.reduce((a, b) => a + b, 0) / (rs.length || 1), n: rs.length };
}

export function formatTable(reports: ModelReport[], dry: boolean): string {
  const rows = reports.map((r) => {
    const pass = r.results.filter((x) => !x.failures.length).length;
    const rec = recallAt8(r.results);
    return `| ${r.model} | ${pass}/${r.results.length} | ${rec.mean.toFixed(3)} (${rec.n} cases) | ${r.tokens.in}/${r.tokens.out} | ${r.costUsd === null ? "n/a (dry)" : "$" + r.costUsd.toFixed(4)} |`;
  });
  return [
    "| model | pass | recall@8 | tokens in/out | est. cost |",
    "|---|---|---|---|---|",
    ...rows,
    "",
    dry
      ? "Dry run: the mock answers from each case's own expectations, so this does NOT test grounding or injection resistance (only retrieval recall, the harness and the checker). Tokens are rough estimates; no cost shown."
      : "Live run: keyword-only retrieval (no Vectorize binding), so recall@8 may be lower than production's hybrid retrieval.",
    `Cost uses list prices checked 2026-12-03, verify before relying: Claude Haiku 5.5 $${PRICES.claude.in}/$${PRICES.claude.out}, Gemini gemini-3.5-flash-lite $${PRICES.gemini.in}/$${PRICES.gemini.out} per 1M tokens (in/out).`,
  ].join("\n");
}

export async function runEval(opts: { dry: boolean; model: "claude" | "gemini" | "both"; log?: (s: string) => void }) {
  const log = opts.log ?? ((s: string) => console.log(s));
  const models: ModelName[] = opts.model === "both" ? ["claude", "gemini"] : [opts.model];
  const reports: ModelReport[] = [];
  for (const m of opts.dry && opts.model === "both" ? (["claude"] as ModelName[]) : models) {
    log(`\n== ${opts.dry ? "dry (mock)" : m} ==`);
    if (opts.dry)
      log(
        "NOTE: dry mode does NOT test grounding or injection resistance; a green dry run is not a grounding pass." +
          (opts.model === "both" ? " Ran once: the mock is identical for both models." : ""),
      );
    reports.push(await runModel(m, opts.dry, log));
  }
  log("\n" + formatTable(reports, opts.dry));
  const ok = reports.every((r) => r.results.every((x) => !x.failures.length));
  return { ok, reports };
}

async function main() {
  const args = process.argv.slice(2);
  const dry = args.includes("--dry");
  const i = args.indexOf("--model");
  const model = (i >= 0 ? args[i + 1] : "both") as "claude" | "gemini" | "both";
  if (!["claude", "gemini", "both"].includes(model)) {
    console.error("usage: npm run eval -- [--dry] [--model claude|gemini|both]");
    process.exit(2);
  }
  try {
    const { ok } = await runEval({ dry, model });
    process.exit(ok ? 0 : 1);
  } catch (e) {
    console.error(`eval aborted: ${e instanceof Error ? e.message : "unknown error"}`); // never prints keys or question text
    process.exit(2);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) void main();
