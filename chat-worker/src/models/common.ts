import type { ChatErrorReason, ChatEvent, ChatRequest, FitItem } from "../../../src/lib/chatProtocol";
import type { Retrieved } from "../retrieve/hybrid";
import { validateTool } from "../tools";

export interface ModelRunner {
  run(req: ChatRequest, passages: Retrieved[], emit: (e: ChatEvent) => void, signal: AbortSignal): Promise<void>;
}

/** Thrown by a runner. `fallback` means the next model may be tried (only if no content was emitted). */
export class ModelError extends Error {
  constructor(
    public reason: ChatErrorReason,
    public fallback: boolean,
  ) {
    super(reason);
  }
}

/** Max model calls per question: the answer, plus one follow-up when it had tool calls and no text. */
export const MAX_CALLS = 2;
export const MAX_OUTPUT_TOKENS = 800;
export const FIT_OUTPUT_TOKENS = 1200;
export const maxOutputTokens = (req: ChatRequest): number => (req.attachment ? FIT_OUTPUT_TOKENS : MAX_OUTPUT_TOKENS);
/** Spec: switch models (or fail) when no first token arrives within 8 s. */
export const FIRST_TOKEN_MS = 8000;

/** Collects what a run emits: validates tools, tracks cited ids, timings and tokens, then emits the trace. */
export function makeSink(emit: (e: ChatEvent) => void, passages: Retrieved[], model: string) {
  const t0 = Date.now();
  const known = new Set(passages.map((r) => r.passage.id));
  const cited = new Set<string>();
  const tokens = { in: 0, out: 0 };
  let first: number | null = null;
  let hasText = false;
  let metaSent = false;
  const touch = () => {
    if (!metaSent) {
      metaSent = true;
      emit({ type: "meta", model });
    }
    first ??= Date.now() - t0;
  };
  return {
    get hasText() {
      return hasText;
    },
    text(delta: string) {
      if (!delta) return;
      touch();
      hasText = true;
      emit({ type: "text", delta });
    },
    tool(name: string, input: unknown) {
      touch();
      const v = validateTool(name, input, known);
      if (v.ok && name === "cite_facts") for (const id of (v.input as { ids: string[] }).ids) cited.add(id);
      if (v.ok && name === "report_fit") {
        const items = (v.input as { items: FitItem[] }).items;
        for (const it of items) for (const id of it.evidence) cited.add(id);
        emit({ type: "fit", items });
        return;
      }
      emit({ type: "tool", name, input: v.ok ? v.input : input, ok: v.ok });
    },
    addTokens(i: number, o: number) {
      tokens.in += i;
      tokens.out += o;
    },
    finish() {
      const total = Date.now() - t0;
      emit({ type: "trace", cited: [...cited], ms: { first: first ?? total, total }, tokens });
    },
  };
}

export function historyPairs(req: ChatRequest): { role: "user" | "assistant"; text: string }[] {
  return [
    ...req.history.flatMap((t) => [
      { role: "user" as const, text: t.question },
      { role: "assistant" as const, text: t.answer },
    ]),
    { role: "user" as const, text: req.question },
  ];
}
