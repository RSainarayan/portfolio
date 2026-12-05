import { describe, it, expect, vi } from "vitest";
import Anthropic from "@anthropic-ai/sdk";
import type { ChatEvent, ChatRequest } from "../../../src/lib/chatProtocol";
import type { Retrieved } from "../retrieve/hybrid";
import type { Env } from "../index";
import { claudeRunner } from "./claude";
import { geminiRunner } from "./gemini";
import { answer, liveAnswer, TOTAL_CAP_MS, FIT_K, FIT_QUERY_CHARS, retrievalQuery } from "../answer";
import { makeSink, maxOutputTokens } from "./common";
import { createHandler } from "../index";
import { ModelError } from "./common";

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
const fakeRunner = (fn: (emit: (e: ChatEvent) => void, signal: AbortSignal) => Promise<void>) => ({
  run: vi.fn(async (_r: unknown, _p: unknown, emit: (e: ChatEvent) => void, s: AbortSignal) => fn(emit, s)),
});

describe("claude runner", () => {
  it("streams text, sends the pinned request parameters and validates tools", async () => {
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
    expect(trace.type).toBe("trace");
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

describe("trace", () => {
  it("trace has cited ids, ms and tokens", async () => {
    const c = client(
      textStream(["Hi"], [{ type: "tool_use", id: "t1", name: "cite_facts", input: { ids: ["core", "bogus"] } }]),
    );
    const { events, emit } = collect();
    await answer(req, env(), deps(claudeRunner(c as never), fakeRunner(async () => {})), emit, signal);
    const trace = events.find((e) => e.type === "trace") as Extract<ChatEvent, { type: "trace" }>;
    expect(trace.cited).toEqual(["core"]);
    expect(trace.tokens).toEqual({ in: 10, out: 5 });
    expect(typeof trace.ms.first).toBe("number");
    expect(trace.ms.total).toBeGreaterThanOrEqual(trace.ms.first);
    expect(Object.keys(trace).sort()).toEqual(["cited", "ms", "tokens", "type"]);
  });

  it("ms.total covers a failed earlier attempt", async () => {
    const slowFail = {
      run: async () => {
        await new Promise((r) => setTimeout(r, 40));
        throw new ModelError("upstream", true);
      },
    };
    const gemini = fakeRunner(async (emit) => {
      emit({ type: "text", delta: "g" });
      emit({ type: "trace", cited: [], ms: { first: 1, total: 2 }, tokens: { in: 0, out: 0 } });
    });
    const { events, emit } = collect();
    await answer(req, env(), deps(slowFail, gemini), emit, signal);
    const trace = events.find((e) => e.type === "trace") as Extract<ChatEvent, { type: "trace" }>;
    expect(trace.ms.total).toBeGreaterThanOrEqual(35);
    expect(trace.ms.first).toBeGreaterThanOrEqual(36);
  });
});

describe("empty answer is not a success", () => {
  const toolBlock = (id: string) => ({ type: "tool_use", id, name: "show_contact", input: {} });
  it("claude: tools only on both calls", async () => {
    const c = client(
      stream([start], msg([toolBlock("a")], "tool_use")),
      stream([start], msg([toolBlock("b")], "tool_use")),
    );
    const { events, emit } = collect();
    await expect(claudeRunner(c as never).run(req, passages, emit, signal)).rejects.toMatchObject({
      reason: "upstream",
    });
    expect(events.some((e) => e.type === "trace")).toBe(false);
  });
  it("claude: empty content / max_tokens with no text", async () => {
    for (const reason of ["end_turn", "max_tokens"]) {
      const c = client(stream([start], msg([], reason)));
      await expect(claudeRunner(c as never).run(req, passages, () => {}, signal)).rejects.toMatchObject({
        reason: "upstream",
        fallback: true,
      });
    }
  });
  it("gemini: empty / MALFORMED_FUNCTION_CALL", async () => {
    const g = {
      models: {
        generateContentStream: vi.fn(async () =>
          (async function* () {
            yield { candidates: [{ finishReason: "MALFORMED_FUNCTION_CALL" }] };
          })(),
        ),
      },
    };
    await expect(geminiRunner(g as never).run(req, passages, () => {}, signal)).rejects.toMatchObject({
      reason: "upstream",
    });
  });
  it("answer: switches to gemini when claude was empty and nothing was emitted", async () => {
    const c = client(stream([start], msg([], "end_turn")));
    const gemini = fakeRunner(async (emit) => emit({ type: "text", delta: "g" }));
    const { events, emit } = collect();
    await answer(req, env(), deps(claudeRunner(c as never), gemini), emit, signal);
    expect(gemini.run).toHaveBeenCalledOnce();
    expect(events.at(-1)).toEqual({ type: "done" });
  });
  it("answer: tool already shown, then empty -> error, no switch", async () => {
    const c = client(
      stream([start], msg([toolBlock("a")], "tool_use")),
      stream([start], msg([toolBlock("b")], "tool_use")),
    );
    const gemini = fakeRunner(async () => {});
    const { events, emit } = collect();
    await answer(req, env(), deps(claudeRunner(c as never), gemini), emit, signal);
    expect(gemini.run).not.toHaveBeenCalled();
    expect(events.slice(-2)).toEqual([{ type: "error", reason: "upstream" }, { type: "done" }]);
  });
});

describe("timeouts", () => {
  const hangUntilAbort = (signal: AbortSignal) =>
    new Promise<never>((_, rej) => signal.addEventListener("abort", () => rej(new Error("aborted"))));

  it("gemini: 8 s first-token timeout is an error, never a fallback", async () => {
    vi.useFakeTimers();
    try {
      const g = {
        models: {
          generateContentStream: vi.fn(async (p: { config: { abortSignal: AbortSignal } }) => hangUntilAbort(p.config.abortSignal)),
        },
      };
      const run = geminiRunner(g as never).run(req, passages, () => {}, signal);
      const assertion = expect(run).rejects.toMatchObject({ reason: "upstream", fallback: false });
      await vi.advanceTimersByTimeAsync(8001);
      await assertion;
    } finally {
      vi.useRealTimers();
    }
  });

  it("25 s cap aborts a hung runner; error after the partial text", async () => {
    vi.useFakeTimers();
    try {
      const hung = fakeRunner(async (emit, s) => {
        emit({ type: "text", delta: "partial" });
        await hangUntilAbort(s);
      });
      const gemini = fakeRunner(async () => {});
      const { events, emit } = collect();
      const done = answer(req, env(), deps(hung, gemini), emit, signal);
      await vi.advanceTimersByTimeAsync(TOTAL_CAP_MS + 1);
      await done;
      expect(gemini.run).not.toHaveBeenCalled();
      expect(events.map((e) => e.type)).toEqual(["passages", "text", "error", "done"]);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("gemini details", () => {
  const gstream = (...chunks: unknown[]) =>
    (async function* () {
      yield* chunks;
    })();

  it("counts thinking tokens as output", async () => {
    const g = {
      models: {
        generateContentStream: vi.fn(async () =>
          gstream({
            candidates: [{ content: { parts: [{ text: "ok" }] }, finishReason: "STOP" }],
            usageMetadata: { promptTokenCount: 7, candidatesTokenCount: 3, thoughtsTokenCount: 20 },
          }),
        ),
      },
    };
    const { events, emit } = collect();
    await geminiRunner(g as never).run(req, passages, emit, signal);
    expect((events.at(-1) as Extract<ChatEvent, { type: "trace" }>).tokens).toEqual({ in: 7, out: 23 });
  });

  it("makes one follow-up call when there is no text, keeping the model parts", async () => {
    const callPart = { functionCall: { name: "open_section", args: { id: "projects" } }, thoughtSignature: "sig" };
    const g = {
      models: {
        generateContentStream: vi
          .fn()
          .mockResolvedValueOnce(gstream({ candidates: [{ content: { role: "model", parts: [callPart] } }] }))
          .mockResolvedValueOnce(gstream({ candidates: [{ content: { parts: [{ text: "Done" }] } }] })),
      },
    };
    const { events, emit } = collect();
    await geminiRunner(g as never).run(req, passages, emit, signal);
    expect(g.models.generateContentStream).toHaveBeenCalledTimes(2);
    const contents = g.models.generateContentStream.mock.calls[1][0].contents;
    expect(contents.at(-2)).toEqual({ role: "model", parts: [callPart] });
    expect(contents.at(-1)).toEqual({
      role: "user",
      parts: [{ functionResponse: { name: "open_section", response: { result: "ok" } } }],
    });
    expect(events).toContainEqual({ type: "text", delta: "Done" });
  });

  it("promptFeedback.blockReason → refusal error", async () => {
    const g = { models: { generateContentStream: vi.fn(async () => gstream({ promptFeedback: { blockReason: "SAFETY" } })) } };
    await expect(geminiRunner(g as never).run(req, passages, () => {}, signal)).rejects.toMatchObject({
      reason: "refusal",
      fallback: false,
    });
  });
});

describe("answer: retrieval wiring", () => {
  it("emits the passages event and runs keyword-only without AI/VECTORS bindings", async () => {
    const retrieveSpy = vi.fn(async (..._a: unknown[]) => passages);
    const { events, emit } = collect();
    const gemini = fakeRunner(async (e) => e({ type: "text", delta: "x" }));
    await answer(req, env({ CHAT_PRIMARY: "gemini" }), { ...deps(null, gemini), retrieve: retrieveSpy as never }, emit, signal);
    expect(retrieveSpy.mock.calls[0][2]).toBeNull();
    expect(events[0]).toEqual({
      type: "passages",
      items: [
        { id: "core", score: 1, kw: 1, vec: 0 },
        { id: "fact-about-1", score: 0.5, kw: 1, vec: 0 },
      ],
    });
  });
  it("uses an embedder when both bindings exist", async () => {
    const retrieveSpy = vi.fn(async (..._a: unknown[]) => passages);
    const e = env({ AI: { run: vi.fn() } as never, VECTORS: { query: vi.fn() } as never, CHAT_PRIMARY: "gemini" });
    await answer(req, e, { ...deps(null, fakeRunner(async () => {})), retrieve: retrieveSpy as never }, () => {}, signal);
    expect(retrieveSpy.mock.calls[0][2]).not.toBeNull();
    const only = env({ AI: {} as never, CHAT_PRIMARY: "gemini" });
    await answer(req, only, { ...deps(null, fakeRunner(async () => {})), retrieve: retrieveSpy as never }, () => {}, signal);
    expect(retrieveSpy.mock.calls[1][2]).toBeNull();
  });
});

describe("liveAnswer", () => {
  const drain = async (it: AsyncIterable<ChatEvent>) => {
    const out: ChatEvent[] = [];
    for await (const e of it) out.push(e);
    return out;
  };
  const geminiOk = {
    models: {
      generateContentStream: vi.fn(async () =>
        (async function* () {
          yield { candidates: [{ content: { parts: [{ text: "from gemini" }] } }] };
        })(),
      ),
    },
  };

  it("missing ANTHROPIC_API_KEY goes straight to gemini; missing both is an upstream error", async () => {
    const claudeFactory = vi.fn();
    const f = { claude: claudeFactory as never, gemini: (() => geminiOk) as never };
    const ok = await drain(liveAnswer(req, env({ GEMINI_API_KEY: "g" }), signal, f));
    expect(claudeFactory).not.toHaveBeenCalled();
    expect(ok).toContainEqual({ type: "text", delta: "from gemini" });
    const none = await drain(liveAnswer(req, env(), signal, f));
    expect(none.slice(-2)).toEqual([{ type: "error", reason: "upstream" }, { type: "done" }]);
  });

  it("the handler's cancel signal reaches the SDK call", async () => {
    let sdkSignal: AbortSignal | undefined;
    const claude = {
      messages: {
        stream: (_b: unknown, o: { signal: AbortSignal }) => {
          sdkSignal = o.signal;
          return {
            async *[Symbol.asyncIterator]() {
              yield start;
              await new Promise((_, rej) => o.signal.addEventListener("abort", () => rej(new Anthropic.APIUserAbortError())));
            },
            finalMessage: async () => msg([]),
          };
        },
      },
    };
    const handler = createHandler({
      limiter: { allow: async () => true },
      answer: (r, e, s) => liveAnswer(r, e, s, { claude: (() => claude) as never, gemini: (() => geminiOk) as never }),
    });
    const res = await handler(
      new Request("https://w.example/chat", {
        method: "POST",
        headers: { origin: "https://rsainarayan.github.io", "content-type": "application/json" },
        body: JSON.stringify({ question: "q", history: [] }),
      }),
      env({ CHAT_ENABLED: "1", LIMITER: "memory", ANTHROPIC_API_KEY: "k", GEMINI_API_KEY: "g" }),
    );
    const reader = res.body!.getReader();
    await reader.read(); // passages event: the SDK call is under way
    await vi.waitFor(() => expect(sdkSignal).toBeDefined());
    expect(sdkSignal!.aborted).toBe(false);
    await reader.cancel();
    await vi.waitFor(() => expect(sdkSignal!.aborted).toBe(true));
  });
});

describe("fit mode", () => {
  const fitReq: ChatRequest = {
    question: "Does he fit?",
    history: [],
    attachment: { name: "jd.txt", text: "J".repeat(3000) },
  };
  it("retrievalQuery and FIT_K wiring", async () => {
    expect(FIT_K).toBe(14);
    expect(FIT_QUERY_CHARS).toBe(2000);
    expect(retrievalQuery(req)).toBe(req.question);
    expect(retrievalQuery(fitReq)).toBe("Does he fit?\n" + "J".repeat(2000));
    const spy = vi.fn(async (..._a: unknown[]) => passages);
    const gemini = fakeRunner(async (e) => e({ type: "text", delta: "x" }));
    await answer(fitReq, env({ CHAT_PRIMARY: "gemini" }), { ...deps(null, gemini), retrieve: spy as never }, () => {}, signal);
    expect(spy.mock.calls[0][0]).toBe(retrievalQuery(fitReq));
    expect(spy.mock.calls[0][3]).toBe(14);
    await answer(req, env({ CHAT_PRIMARY: "gemini" }), { ...deps(null, gemini), retrieve: spy as never }, () => {}, signal);
    expect(spy.mock.calls[1][3]).toBeUndefined();
  });
  it("maxOutputTokens", () => {
    expect(maxOutputTokens(req)).toBe(800);
    expect(maxOutputTokens(fitReq)).toBe(1200);
  });
  it("makeSink emits a fit event per valid report_fit and cites its evidence", () => {
    const { events, emit } = collect();
    const sink = makeSink(emit, passages, "m");
    sink.tool("report_fit", { items: [{ requirement: "A", status: "matched", evidence: ["core", "nope"] }] });
    sink.tool("report_fit", { items: [{ requirement: "B", status: "partial", evidence: ["core"] }] });
    sink.tool("report_fit", { items: [{ requirement: "C", status: "none", evidence: ["fact-about-1"] }] });
    sink.tool("report_fit", { items: "bad" });
    sink.finish();
    const fits = events.filter((e) => e.type === "fit");
    expect(fits).toEqual([
      { type: "fit", items: [{ requirement: "A", status: "matched", evidence: ["core"] }] },
      { type: "fit", items: [{ requirement: "B", status: "partial", evidence: ["core"] }] },
      { type: "fit", items: [{ requirement: "C", status: "none", evidence: [] }] },
    ]);
    expect(events).toContainEqual({ type: "tool", name: "report_fit", input: { items: "bad" }, ok: false });
    expect((events.at(-1) as Extract<ChatEvent, { type: "trace" }>).cited).toEqual(["core"]);
  });
  it("claude: 1200 tokens + report_fit with an attachment; 800 and none without; text-only is fine", async () => {
    const c = client(textStream(["ok"]), textStream(["ok"]));
    await claudeRunner(c as never).run(fitReq, passages, () => {}, signal);
    await claudeRunner(c as never).run(req, passages, () => {}, signal);
    const [a] = c.messages.stream.mock.calls[0];
    const [b] = c.messages.stream.mock.calls[1];
    expect(a.max_tokens).toBe(1200);
    expect(a.tools.map((t: { name: string }) => t.name)).toContain("report_fit");
    expect(a.tools.every((t: { strict: boolean }) => t.strict === true)).toBe(true);
    expect(a.system).toContain("<job_description");
    expect(b.max_tokens).toBe(800);
    expect(b.tools.map((t: { name: string }) => t.name)).not.toContain("report_fit");
    expect(b.system).not.toContain("job_description");
  });
  it("gemini: same budget and tool switch", async () => {
    const mk = () => ({ models: { generateContentStream: vi.fn(async () => (async function* () { yield { candidates: [{ content: { parts: [{ text: "ok" }] } }] }; })()) } });
    const g = mk();
    await geminiRunner(g as never).run(fitReq, passages, () => {}, signal);
    const p1 = (g.models.generateContentStream.mock.calls[0] as any)[0];
    expect(p1.config.maxOutputTokens).toBe(1200);
    expect(p1.config.tools[0].functionDeclarations.map((d: { name: string }) => d.name)).toContain("report_fit");
    expect(p1.config.systemInstruction).toContain("<job_description");
    const g2 = mk();
    await geminiRunner(g2 as never).run(req, passages, () => {}, signal);
    const p2 = (g2.models.generateContentStream.mock.calls[0] as any)[0];
    expect(p2.config.maxOutputTokens).toBe(800);
    expect(p2.config.tools[0].functionDeclarations.map((d: { name: string }) => d.name)).not.toContain("report_fit");
  });
});
