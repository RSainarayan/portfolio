import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { streamAnswer } from "./chatClient";
import type { ChatEvent, ChatRequest } from "./chatProtocol";

const req: ChatRequest = { question: "hi", history: [] };
const enc = new TextEncoder();

function streamOf(chunks: string[]): Response {
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      for (const ch of chunks) c.enqueue(enc.encode(ch));
      c.close();
    },
  });
  return new Response(body, { status: 200 });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("streamAnswer", () => {
  it("parses NDJSON split across chunks", async () => {
    const lines =
      [
        JSON.stringify({ type: "text", delta: "Hel" }),
        JSON.stringify({ type: "text", delta: "lo" }),
        JSON.stringify({ type: "done" }),
      ].join("\n") + "\n";
    // Split mid-line, including inside a JSON string.
    const chunks = [lines.slice(0, 15), lines.slice(15, 40), lines.slice(40)];
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => streamOf(chunks)),
    );
    const got: ChatEvent[] = [];
    const r = await streamAnswer("https://w.test", req, (e) => got.push(e), new AbortController().signal);
    expect(r).toBe("ok");
    expect(got.map((e) => e.type)).toEqual(["text", "text", "done"]);
    expect(
      got
        .filter((e) => e.type === "text")
        .map((e) => (e as { delta: string }).delta)
        .join(""),
    ).toBe("Hello");
  });

  it("falls back on 500", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("nope", { status: 500 })),
    );
    const got: ChatEvent[] = [];
    const r = await streamAnswer("https://w.test", req, (e) => got.push(e), new AbortController().signal);
    expect(r).toBe("fallback");
    expect(got).toEqual([]);
  });

  describe("timers", () => {
    beforeEach(() => vi.useFakeTimers());

    const hang = () =>
      vi.fn(
        (_u: unknown, init: RequestInit) =>
          new Promise<Response>((_res, rej) => {
            init.signal?.addEventListener("abort", () => rej(new DOMException("Aborted", "AbortError")));
          }),
      );

    it("falls back when worker times out", async () => {
      vi.stubGlobal("fetch", hang());
      const p = streamAnswer("https://w.test", req, () => {}, new AbortController().signal);
      await vi.advanceTimersByTimeAsync(7999);
      let settled = false;
      void p.then(() => (settled = true));
      await Promise.resolve();
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      await expect(p).resolves.toBe("fallback");
    });

    it("idle guard fires 20 s after the first event when no text has arrived", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn(async (_u: unknown, init: RequestInit) => {
          const body = new ReadableStream<Uint8Array>({
            start(c) {
              c.enqueue(enc.encode(JSON.stringify({ type: "passages", items: [] }) + "\n"));
              init.signal?.addEventListener("abort", () => c.error(new DOMException("Aborted", "AbortError")));
            },
          });
          return new Response(body, { status: 200 });
        }),
      );
      let settled = false;
      const p = streamAnswer("https://w.test", req, () => {}, new AbortController().signal);
      void p.then(() => (settled = true));
      await vi.advanceTimersByTimeAsync(19_999);
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      await expect(p).resolves.toBe("fallback");
    });

    it("caps the whole answer at 45 s even while events keep arriving", async () => {
      let push!: () => void;
      vi.stubGlobal(
        "fetch",
        vi.fn(async (_u: unknown, init: RequestInit) => {
          const body = new ReadableStream<Uint8Array>({
            start(c) {
              push = () => c.enqueue(enc.encode(JSON.stringify({ type: "text", delta: "x" }) + "\n"));
              init.signal?.addEventListener("abort", () => c.error(new DOMException("Aborted", "AbortError")));
            },
          });
          return new Response(body, { status: 200 });
        }),
      );
      let settled = false;
      const p = streamAnswer("https://w.test", req, () => {}, new AbortController().signal);
      void p.then(() => (settled = true));
      await vi.advanceTimersByTimeAsync(0);
      for (let t = 0; t < 40_000; t += 10_000) {
        push();
        await vi.advanceTimersByTimeAsync(10_000);
      }
      push();
      await vi.advanceTimersByTimeAsync(4_999);
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      await expect(p).resolves.toBe("partial");
    });

    it("returns aborted when the caller cancels, keeping the events already delivered", async () => {
      const got: ChatEvent[] = [];
      const ctrl = new AbortController();
      vi.stubGlobal(
        "fetch",
        vi.fn(async (_u: unknown, init: RequestInit) => {
          const body = new ReadableStream<Uint8Array>({
            start(c) {
              c.enqueue(enc.encode(JSON.stringify({ type: "text", delta: "Hi" }) + "\n"));
              init.signal?.addEventListener("abort", () => c.error(new DOMException("Aborted", "AbortError")));
            },
          });
          return new Response(body, { status: 200 });
        }),
      );
      const p = streamAnswer("https://w.test", req, (e) => got.push(e), ctrl.signal);
      await vi.advanceTimersByTimeAsync(10);
      ctrl.abort();
      await expect(p).resolves.toBe("aborted");
      expect(got).toHaveLength(1);
    });

    it("returns partial when the stream stalls after some text", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn(async (_u: unknown, init: RequestInit) => {
          const body = new ReadableStream<Uint8Array>({
            start(c) {
              c.enqueue(enc.encode(JSON.stringify({ type: "text", delta: "Hi" }) + "\n"));
              init.signal?.addEventListener("abort", () => c.error(new DOMException("Aborted", "AbortError")));
            },
          });
          return new Response(body, { status: 200 });
        }),
      );
      const p = streamAnswer("https://w.test", req, () => {}, new AbortController().signal);
      await vi.advanceTimersByTimeAsync(20_000);
      await expect(p).resolves.toBe("partial");
    });

    it("returns partial when a fit list arrived and the stream then errored, with no text", async () => {
      const body = [
        { type: "fit", items: [{ requirement: "R", status: "none", evidence: [] }] },
        { type: "error", reason: "upstream" },
      ]
        .map((e) => JSON.stringify(e) + "\n")
        .join("");
      vi.stubGlobal("fetch", vi.fn(async () => new Response(body, { status: 200 })));
      await expect(streamAnswer("https://w.test", req, () => {}, new AbortController().signal)).resolves.toBe("partial");
    });
  });
});
