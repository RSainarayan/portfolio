import type { ChatEvent, ChatRequest } from "../../src/lib/chatProtocol";
import { buildCorpus, type Passage } from "../../src/lib/corpus";
import type { Env } from "./index";
import { ModelError, type ModelRunner } from "./models/common";
import { createClaudeClient, claudeRunner } from "./models/claude";
import { createGeminiClient, geminiRunner } from "./models/gemini";
import { retrieve } from "./retrieve/hybrid";
import { vectorizeEmbedder } from "./retrieve/vector";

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
  const corpus = deps.corpus ?? buildCorpus();
  // Keyword-only when either binding is missing.
  const embedder = env.AI && env.VECTORS ? vectorizeEmbedder(env.AI as never, env.VECTORS as never) : null;
  const passages = await deps.retrieve(req.question, corpus, embedder);
  emit({
    type: "passages",
    items: passages.map((r) => ({ id: r.passage.id, score: r.score, kw: r.kw ?? 0, vec: r.vec ?? 0 })),
  });

  const order = env.CHAT_PRIMARY === "gemini" ? [deps.gemini] : [deps.claude, deps.gemini];
  let content = false; // text or tool output already reached the visitor: never switch models then
  const track = (e: ChatEvent) => {
    if (e.type === "text" || e.type === "tool") content = true;
    emit(e);
  };

  for (const [i, runner] of order.entries()) {
    try {
      await runner.run(req, passages, track, signal);
      emit({ type: "done" });
      return;
    } catch (e) {
      if (signal.aborted) return; // the visitor left
      const err = e instanceof ModelError ? e : new ModelError("upstream", false);
      if (err.fallback && !content && i < order.length - 1) continue;
      emit({ type: "error", reason: err.reason });
      emit({ type: "done" });
      return;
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

/** The production AnswerFn: real SDK clients, built per request from the Worker secrets. */
export function liveAnswer(req: ChatRequest, env: Env, signal: AbortSignal): AsyncIterable<ChatEvent> {
  return eventStream(async (emit) =>
    answer(
      req,
      env,
      {
        // Clients are built lazily so a missing key only fails the model that needs it.
        claude: { run: (...a) => claudeRunner(createClaudeClient(env.ANTHROPIC_API_KEY)).run(...a) },
        gemini: { run: (...a) => geminiRunner(createGeminiClient(env.GEMINI_API_KEY)).run(...a) },
        retrieve,
      },
      emit,
      signal,
    ),
  );
}
