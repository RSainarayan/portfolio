import type { ChatEvent, ChatRequest } from "../../src/lib/chatProtocol";
import { buildCorpus, type Passage } from "../../src/lib/corpus";
import type { Env } from "./index";
import { ModelError, type ModelRunner } from "./models/common";
import { createClaudeClient, claudeRunner } from "./models/claude";
import { createGeminiClient, geminiRunner } from "./models/gemini";
import { retrieve } from "./retrieve/hybrid";
import { vectorizeEmbedder } from "./retrieve/vector";

/** Wall-clock cap per runner (all of its model calls). Aborts through the AbortSignal. */
export const TOTAL_CAP_MS = 25_000;

export const FIT_K = 14;
export const FIT_QUERY_CHARS = 2000;

/** The question, plus the start of the job description when there is one. */
export function retrievalQuery(req: ChatRequest): string {
  return req.attachment ? `${req.question}\n${req.attachment.text.slice(0, FIT_QUERY_CHARS)}` : req.question;
}

export interface AnswerDeps {
  claude: ModelRunner;
  gemini: ModelRunner;
  retrieve: typeof retrieve;
  corpus?: Passage[];
}

/**
 * Retrieval, then the primary model, then (only for Claude, only if nothing was shown yet)
 * Gemini. Gemini failures and refusals end in an error event; the site shows the scripted answer.
 */
export async function answer(
  req: ChatRequest,
  env: Env,
  deps: AnswerDeps,
  emit: (e: ChatEvent) => void,
  signal: AbortSignal = new AbortController().signal,
): Promise<void> {
  const t0 = Date.now();
  const corpus = deps.corpus ?? buildCorpus();
  // Keyword-only when either binding is missing.
  const embedder = env.AI && env.VECTORS ? vectorizeEmbedder(env.AI as never, env.VECTORS as never) : null;
  const passages = await (req.attachment
    ? deps.retrieve(retrievalQuery(req), corpus, embedder, FIT_K)
    : deps.retrieve(retrievalQuery(req), corpus, embedder));
  emit({
    type: "passages",
    items: passages.map((r) => ({ id: r.passage.id, score: r.score, kw: r.kw ?? 0, vec: r.vec ?? 0 })),
  });

  const order = env.CHAT_PRIMARY === "gemini" ? [deps.gemini] : [deps.claude, deps.gemini];
  let content = false; // text or tool output already reached the visitor: never switch models then

  for (const [i, runner] of order.entries()) {
    const runStart = Date.now();
    const track = (e: ChatEvent) => {
      if (e.type === "text" || e.type === "tool" || e.type === "fit") content = true;
      // Timings cover the whole answer (including a failed earlier attempt), not just this runner.
      if (e.type === "trace") e = { ...e, ms: { first: e.ms.first + (runStart - t0), total: Date.now() - t0 } };
      emit(e);
    };
    const ctl = new AbortController();
    const onAbort = () => ctl.abort();
    if (signal.aborted) ctl.abort();
    signal.addEventListener("abort", onAbort);
    const cap = setTimeout(() => ctl.abort(), TOTAL_CAP_MS);
    try {
      await runner.run(req, passages, track, ctl.signal);
      emit({ type: "done" });
      return;
    } catch (e) {
      if (signal.aborted) return; // the visitor left
      const err = e instanceof ModelError ? e : new ModelError("upstream", false);
      if (err.fallback && !content && i < order.length - 1) continue;
      emit({ type: "error", reason: err.reason });
      emit({ type: "done" });
      return;
    } finally {
      clearTimeout(cap);
      signal.removeEventListener("abort", onAbort);
    }
  }
}

/** Turns a callback-style run into the AsyncIterable the handler streams. */
export function eventStream(run: (emit: (e: ChatEvent) => void) => Promise<void>): AsyncGenerator<ChatEvent> {
  const queue: ChatEvent[] = [];
  let wake: (() => void) | null = null;
  let finished = false;
  let failure: unknown;
  run((e) => {
    queue.push(e);
    wake?.();
  })
    .catch((err) => {
      failure = err;
    })
    .finally(() => {
      finished = true;
      wake?.();
    });
  return (async function* () {
    for (;;) {
      if (queue.length) {
        yield queue.shift()!;
        continue;
      }
      if (finished) break;
      await new Promise<void>((r) => (wake = r));
      wake = null;
    }
    if (failure) throw failure;
  })();
}

export interface ClientFactories {
  claude: typeof createClaudeClient;
  gemini: typeof createGeminiClient;
}

/**
 * The production AnswerFn: real SDK clients, built lazily per request from the Worker secrets.
 * `signal` is the handler's abort signal (aborted when the visitor cancels); answer() derives one
 * signal per runner from it, and that derived signal is what reaches the SDK calls.
 * A missing Anthropic key counts as the billing/permission class (go to Gemini); a missing
 * Gemini key is a plain upstream error.
 */
export function liveAnswer(
  req: ChatRequest,
  env: Env,
  signal: AbortSignal,
  factories: ClientFactories = { claude: createClaudeClient, gemini: createGeminiClient },
): AsyncIterable<ChatEvent> {
  return eventStream(async (emit) =>
    answer(
      req,
      env,
      {
        claude: {
          run: (...a) => {
            if (!env.ANTHROPIC_API_KEY) return Promise.reject(new ModelError("upstream", true));
            return claudeRunner(factories.claude(env.ANTHROPIC_API_KEY)).run(...a);
          },
        },
        gemini: {
          run: (...a) => {
            if (!env.GEMINI_API_KEY) return Promise.reject(new ModelError("upstream", false));
            return geminiRunner(factories.gemini(env.GEMINI_API_KEY)).run(...a);
          },
        },
        retrieve,
      },
      emit,
      signal,
    ),
  );
}
