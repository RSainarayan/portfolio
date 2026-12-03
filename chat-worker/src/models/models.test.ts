import { describe, it, expect, vi } from "vitest";
import Anthropic from "@anthropic-ai/sdk";
import type { ChatEvent, ChatRequest } from "../../../src/lib/chatProtocol";
import type { Retrieved } from "../retrieve/hybrid";
import type { Env } from "../index";
import { claudeRunner } from "./claude";
import { geminiRunner } from "./gemini";
import { answer } from "../answer";

const passages: Retrieved[] = [
  { passage: { id: "core", kind: "core", text: "Core", sectionId: "about" }, score: 1, kw: 1, vec: null },
  { passage: { id: "fact-about-1", kind: "fact", text: "Fact one", sectionId: "about" }, score: 0.5, kw: 1, vec: null },
];
const req: ChatRequest = { question: "Who is he?", history: [{ question: "hi", answer: "hello" }] };
const signal = new AbortController().signal;

// ---- fake Claude client ----
const start = { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } };
const delta = (t: string) => ({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: t } });
type Msg = { content: unknown[]; stop_reason: string; usage: { input_tokens: number; output_tokens: number } };
const msg = (content: unknown[], stop_reason = "end_turn", u = { input_tokens: 10, output_tokens: 5 }): Msg => ({
  content,
  stop_reason,
  usage: u,
});
function stream(events: unknown[], final: Msg) {
  return {
    async *[Symbol.asyncIterator]() {
      for (const e of events) {
        if (e instanceof Error) throw e;
        yield e;
      }
    },
    finalMessage: async () => final,
  };
}
const textStream = (parts: string[], extra: unknown[] = []) =>
  stream([start, ...parts.map(delta)], msg([{ type: "text", text: parts.join("") }, ...extra]));
function client(...streams: ReturnType<typeof stream>[]) {
  const fn = vi.fn();
  streams.forEach((s) => fn.mockReturnValueOnce(s));
  return { messages: { stream: fn } } as never as { messages: { stream: typeof fn } };
}
const collect = () => {
  const events: ChatEvent[] = [];
  return { events, emit: (e: ChatEvent) => void events.push(e) };
};
const apiErr = (status: number, type: string) =>
  Anthropic.APIError.generate(status, { type: "error", error: { type, message: "x" } }, "x", new Headers());
const midStream = (type: string) => new Anthropic.APIError(undefined, { type: "error", error: { type, message: "x" } }, "x", undefined, type as never);

const env = (o: Partial<Env> = {}) => ({ CHAT_PRIMARY: "claude", ...o }) as Env;
const deps = (claude: unknown, gemini: unknown) => ({
  claude: claude as never,
  gemini: gemini as never,
  retrieve: (async () => passages) as never,
  corpus: [],
});
const fakeRunner = (fn: (emit: (e: ChatEvent) => void) => Promise<void>) => ({ run: vi.fn(async (_r, _p, emit) => fn(emit)) });

describe("claude runner", () => {
  it("streams text, sends the pinned request parameters and cites validated ids in the trace", async () => {
    const c = client(
      textStream(["Hel", "lo"], [
        { type: "tool_use", id: "t1", name: "cite_facts", input: { ids: ["fact-about-1", "bogus"] } },
        { type: "tool_use", id: "t2", name: "open_section", input: { id: "nope" } },
      ]),
    );
    const { events, emit } = collect();
    await claudeRunner(c as never).run(req, passages, emit, signal);
    const [body] = c.messages.stream.mock.calls[0];
    expect(body.model).toBe("claude-haiku-5-5");
    expect(body.max_tokens).toBe(800);
    expect(body.output_config).toEqual({ effort: "low" });
    expect(body.tool_choice).toEqual({ type: "auto" });
    expect(body).not.toHaveProperty("thinking");
    expect(body).not.toHaveProperty("temperature");
    expect(body.tools.every((t: { strict: boolean }) => t.strict === true)).toBe(true);
    expect(body.messages[0]).toEqual({ role: "user", content: "hi" });
    expect(events.filter((e) => e.type === "text").map((e) => (e as { delta: string }).delta)).toEqual(["Hel", "lo"]);
    expect(events).toContainEqual({ type: "tool", name: "cite_facts", input: { ids: ["fact-about-1"] }, ok: true });
    expect(events).toContainEqual({ type: "tool", name: "open_section", input: { id: "nope" }, ok: false });
    const trace = events.at(-1) as Extract<ChatEvent, { type: "trace" }>;
    expect(trace.type).toBe("trace"); // trace has cited ids, ms and tokens
    expect(trace.cited).toEqual(["fact-about-1"]);
    expect(trace.tokens).toEqual({ in: 10, out: 5 });
    expect(trace.ms.total).toBeGreaterThanOrEqual(trace.ms.first);
    expect(JSON.stringify(trace)).not.toContain("Who is he");
  });

  it("makes one follow-up when no text", async () => {
    const toolOnly = [
      { type: "thinking", thinking: "hm", signature: "sig" },
      { type: "tool_use", id: "t1", name: "open_section", input: { id: "projects" } },
      { type: "tool_use", id: "t2", name: "show_contact", input: {} },
    ];
    const first = stream([start], msg(toolOnly, "tool_use", { input_tokens: 10, output_tokens: 2 }));
    const second = textStream(["Here you go"]);
    const c = client(first, second);
    const { events, emit } = collect();
    await claudeRunner(c as never).run(req, passages, emit, signal);
    expect(c.messages.stream).toHaveBeenCalledTimes(2);
    const followMsgs = c.messages.stream.mock.calls[1][0].messages;
    const [asst, user] = followMsgs.slice(-2);
    expect(asst).toEqual({ role: "assistant", content: toolOnly });
    expect(user.role).toBe("user");
    expect(user.content.map((b: { tool_use_id: string }) => b.tool_use_id)).toEqual(["t1", "t2"]);
    expect(events.some((e) => e.type === "text")).toBe(true);
    expect((events.at(-1) as Extract<ChatEvent, { type: "trace" }>).tokens).toEqual({ in: 20, out: 7 });
  });

  it("refusal → error refusal", async () => {
    const c = client(stream([start], msg([], "refusal")));
    const { emit } = collect();
    await expect(claudeRunner(c as never).run(req, passages, emit, signal)).rejects.toMatchObject({
      reason: "refusal",
      fallback: false,
    });
  });

  it("first-token timeout (8 s) is a fallback error", async () => {
    vi.useFakeTimers();
    try {
      const hang = vi.fn((_b: unknown, o: { signal: AbortSignal }) => ({
        async *[Symbol.asyncIterator]() {
          await new Promise((_, rej) => o.signal.addEventListener("abort", () => rej(new Anthropic.APIUserAbortError())));
        },
        finalMessage: async () => msg([]),
      }));
      const run = claudeRunner({ messages: { stream: hang } } as never).run(req, passages, () => {}, signal);
      const assertion = expect(run).rejects.toMatchObject({ fallback: true });
      await vi.advanceTimersByTimeAsync(8001);
      await assertion;
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("answer: fallback", () => {
  it.each([
    ["429", () => apiErr(429, "rate_limit_error")],
    ["529", () => apiErr(529, "overloaded_error")],
    ["402 billing", () => apiErr(402, "billing_error")],
    ["403", () => apiErr(403, "permission_error")],
    ["500", () => apiErr(500, "api_error")],
    ["connection", () => new Anthropic.APIConnectionError({ message: "down" })],
    ["mid-stream overloaded", () => midStream("overloaded_error")],
    ["mid-stream rate limit", () => midStream("rate_limit_error")],
  ])("switches to gemini on %s", async (_n, mk) => {
    const c = client(stream([mk()], msg([])));
    const gemini = fakeRunner(async (emit) => emit({ type: "text", delta: "from gemini" }));
    const { events, emit } = collect();
    await answer(req, env(), deps(claudeRunner(c as never), gemini), emit, signal);
    expect(gemini.run).toHaveBeenCalledOnce();
    expect(events).toContainEqual({ type: "text", delta: "from gemini" });
    expect(events.at(-1)).toEqual({ type: "done" });
    expect(events.some((e) => e.type === "error")).toBe(false);
  });

  it("does not switch on 400/401", async () => {
    for (const status of [400, 401]) {
      const c = client(stream([apiErr(status, "invalid_request_error")], msg([])));
      const gemini = fakeRunner(async () => {});
      const { events, emit } = collect();
      await answer(req, env(), deps(claudeRunner(c as never), gemini), emit, signal);
      expect(gemini.run).not.toHaveBeenCalled();
      expect(events.slice(-2)).toEqual([{ type: "error", reason: "upstream" }, { type: "done" }]);
    }
  });

  it("does not switch after partial text", async () => {
    const c = client(stream([start, delta("Par"), midStream("overloaded_error")], msg([])));
    const gemini = fakeRunner(async () => {});
    const { events, emit } = collect();
    await answer(req, env(), deps(claudeRunner(c as never), gemini), emit, signal);
    expect(gemini.run).not.toHaveBeenCalled();
    const types = events.map((e) => e.type);
    expect(types.indexOf("text")).toBeLessThan(types.indexOf("error"));
    expect(events.slice(-2)).toEqual([{ type: "error", reason: "upstream" }, { type: "done" }]);
  });

  it("refusal → error refusal, no switch", async () => {
    const c = client(stream([start], msg([], "refusal")));
    const gemini = fakeRunner(async () => {});
    const { events, emit } = collect();
    await answer(req, env(), deps(claudeRunner(c as never), gemini), emit, signal);
    expect(gemini.run).not.toHaveBeenCalled();
    expect(events.slice(-2)).toEqual([{ type: "error", reason: "refusal" }, { type: "done" }]);
  });

  it("CHAT_PRIMARY=gemini uses gemini first", async () => {
    const claude = fakeRunner(async () => {});
    const gemini = fakeRunner(async (emit) => emit({ type: "text", delta: "g" }));
    const { events, emit } = collect();
    await answer(req, env({ CHAT_PRIMARY: "gemini" }), deps(claude, gemini), emit, signal);
    expect(claude.run).not.toHaveBeenCalled();
    expect(events.map((e) => e.type)).toEqual(["passages", "text", "done"]);
  });
});

describe("gemini runner", () => {
  const chunk = (parts: unknown[], finishReason?: string, usage?: object) => ({
    candidates: [{ content: { role: "model", parts }, finishReason }],
    usageMetadata: usage,
  });
  const gclient = (...runs: unknown[][]) => {
    const fn = vi.fn();
    runs.forEach((chunks) =>
      fn.mockResolvedValueOnce(
        (async function* () {
          for (const c of chunks) {
            if (c instanceof Error) throw c;
            yield c;
          }
        })(),
      ),
    );
    return { models: { generateContentStream: fn } };
  };

  it("streams text, validates tools and reports usage", async () => {
    const g = gclient([
      chunk([{ text: "Hi " }]),
      chunk([{ text: "there" }, { functionCall: { name: "cite_facts", args: { ids: ["core"] } } }], "STOP", {
        promptTokenCount: 30,
        candidatesTokenCount: 4,
      }),
    ]);
    const { events, emit } = collect();
    await geminiRunner(g as never).run(req, passages, emit, signal);
    const params = g.models.generateContentStream.mock.calls[0][0];
    expect(params.model).toBe("gemini-3.5-flash-lite");
    expect(params.config.maxOutputTokens).toBe(800);
    expect(events.filter((e) => e.type === "text")).toHaveLength(2);
    const trace = events.at(-1) as Extract<ChatEvent, { type: "trace" }>;
    expect(trace.cited).toEqual(["core"]);
    expect(trace.tokens).toEqual({ in: 30, out: 4 });
  });

  it("safety block → refusal error, other failure → upstream error (never a fallback)", async () => {
    const { emit } = collect();
    await expect(
      geminiRunner(gclient([chunk([], "SAFETY")]) as never).run(req, passages, emit, signal),
    ).rejects.toMatchObject({ reason: "refusal", fallback: false });
    await expect(
      geminiRunner(gclient([new Error("boom")]) as never).run(req, passages, emit, signal),
    ).rejects.toMatchObject({ reason: "upstream", fallback: false });
  });
});
