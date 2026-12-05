import { describe, it, expect, vi, afterEach } from "vitest";
import { createHandler } from "./index";
import type { Env } from "./index";
import type { ChatEvent } from "../../src/lib/chatProtocol";

const ORIGIN = "https://rsainarayan.github.io";
const env = (o: Partial<Env> = {}) => ({ CHAT_ENABLED: "1", CHAT_PRIMARY: "claude", LIMITER: "memory", ...o }) as Env;
const post = (body: unknown, headers: Record<string, string> = {}) =>
  new Request("https://w.example/chat", {
    method: "POST",
    headers: { origin: ORIGIN, "content-type": "application/json", "cf-connecting-ip": "9.9.9.9", ...headers },
    body: JSON.stringify(body),
  });
const events = async (r: Response): Promise<ChatEvent[]> =>
  (await r.text()).split("\n").filter(Boolean).map((l) => JSON.parse(l));
const allow = { allow: async () => true };

afterEach(() => vi.restoreAllMocks());

describe("handler", () => {
  it("streams NDJSON from the injected answer", async () => {
    const answer = async function* (): AsyncGenerator<ChatEvent> {
      yield { type: "text", delta: "hi" };
      yield { type: "done" };
    };
    const h = createHandler({ answer, limiter: allow });
    const r = await h(post({ question: "who?", history: [] }), env());
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toContain("application/x-ndjson");
    expect(r.headers.get("access-control-allow-origin")).toBe(ORIGIN);
    expect(await events(r)).toEqual([{ type: "text", delta: "hi" }, { type: "done" }]);
  });
  it("default stub emits upstream error then done", async () => {
    const h = createHandler({ limiter: allow });
    expect(await events(await h(post({ question: "x", history: [] }), env()))).toEqual([
      { type: "error", reason: "upstream" },
      { type: "done" },
    ]);
  });
  it("bad request -> 400 bad_request", async () => {
    const h = createHandler({ limiter: allow });
    const r = await h(post({ question: "a".repeat(201), history: [] }), env());
    expect(r.status).toBe(400);
    expect(await events(r)).toContainEqual({ type: "error", reason: "bad_request" });
  });
  it("invalid JSON -> 400", async () => {
    const h = createHandler({ limiter: allow });
    const req = new Request("https://w.example/chat", { method: "POST", headers: { origin: ORIGIN }, body: "{nope" });
    expect((await h(req, env())).status).toBe(400);
  });
  it("CORS allows only github.io origin", async () => {
    const h = createHandler({ limiter: allow });
    const r = await h(post({ question: "x" }, { origin: "https://evil.example" }), env());
    expect(r.status).toBe(403);
    expect(r.headers.get("access-control-allow-origin")).toBeNull();
  });
  it("localhost only with flag", async () => {
    const h = createHandler({ limiter: allow });
    const lh = { origin: "http://localhost:3000" };
    expect((await h(post({ question: "x" }, lh), env())).status).toBe(403);
    const r = await h(post({ question: "x" }, lh), env({ ALLOW_LOCALHOST: "1" }));
    expect(r.status).toBe(200);
    expect(r.headers.get("access-control-allow-origin")).toBe("http://localhost:3000");
  });
  it("OPTIONS preflight 204", async () => {
    const h = createHandler({ limiter: allow });
    const r = await h(new Request("https://w.example/chat", { method: "OPTIONS", headers: { origin: ORIGIN } }), env());
    expect(r.status).toBe(204);
    expect(r.headers.get("access-control-allow-origin")).toBe(ORIGIN);
    expect(r.headers.get("access-control-allow-methods")).toContain("POST");
    const bad = await h(new Request("https://w.example/chat", { method: "OPTIONS", headers: { origin: "https://evil.example" } }), env());
    expect(bad.headers.get("access-control-allow-origin")).toBeNull();
  });
  it("CHAT_ENABLED=0 -> error disabled", async () => {
    const h = createHandler({ limiter: allow });
    const r = await h(post({ question: "x" }), env({ CHAT_ENABLED: "0" }));
    expect(r.status).toBe(503);
    expect(await events(r)).toEqual([{ type: "error", reason: "disabled" }, { type: "done" }]);
  });
  it("limiter denial -> 429 with error limit, keyed by CF-Connecting-IP", async () => {
    const seen: string[] = [];
    const h = createHandler({ limiter: { allow: async (ip) => (seen.push(ip), false) } });
    const r = await h(post({ question: "x" }), env());
    expect(r.status).toBe(429);
    expect(await events(r)).toContainEqual({ type: "error", reason: "limit" });
    expect(seen).toEqual(["9.9.9.9"]);
    const h2 = createHandler({ limiter: { allow: async (ip) => (seen.push(ip), true) } });
    await h2(post({ question: "x" }, { "cf-connecting-ip": "" }), env());
    expect(seen[1]).toBe("unknown");
  });
  it("413 for oversized body", async () => {
    const h = createHandler({ limiter: allow });
    const r = await h(post({ question: "x", history: [], pad: "z".repeat(40000) }), env());
    expect(r.status).toBe(413);
    expect(r.headers.get("access-control-allow-origin")).toBe(ORIGIN);
  });
  it("500 carries CORS and an NDJSON error", async () => {
    const h = createHandler({ limiter: { allow: async () => { throw new Error("boom"); } } });
    const r = await h(post({ question: "x" }), env());
    expect(r.status).toBe(500);
    expect(r.headers.get("access-control-allow-origin")).toBe(ORIGIN);
    expect(await events(r)).toContainEqual({ type: "error", reason: "upstream" });
  });
  it("missing limiter binding -> 503", async () => {
    const h = createHandler();
    expect((await h(post({ question: "x" }), env({ LIMITER: undefined }))).status).toBe(503);
  });
  it("client cancel aborts the answer", async () => {
    let signal!: AbortSignal;
    let stopped = false;
    const answer = async function* (_r: unknown, _e: unknown, s: AbortSignal): AsyncGenerator<ChatEvent> {
      signal = s;
      try {
        yield { type: "text", delta: "a" };
        await new Promise((res) => s.addEventListener("abort", res));
        yield { type: "text", delta: "b" };
      } finally {
        stopped = true;
      }
    };
    const h = createHandler({ answer, limiter: allow });
    const r = await h(post({ question: "x" }), env());
    const reader = r.body!.getReader();
    await reader.read();
    await reader.cancel();
    await new Promise((res) => setTimeout(res, 10));
    expect(signal.aborted).toBe(true);
    expect(stopped).toBe(true);
  });
  it("404 for other paths, 405 for other methods", async () => {
    const h = createHandler({ limiter: allow });
    expect((await h(new Request("https://w.example/nope", { method: "POST", headers: { origin: ORIGIN } }), env())).status).toBe(404);
    expect((await h(new Request("https://w.example/chat", { method: "GET", headers: { origin: ORIGIN } }), env())).status).toBe(405);
  });
  it("does not log question text", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    const secret = "SECRET-QUESTION-TEXT";
    const h = createHandler({ limiter: allow });
    await (await h(post({ question: secret, history: [] }), env())).text();
    const h2 = createHandler({ limiter: { allow: async () => false } });
    await h2(post({ question: secret }), env());
    const logged = spies.flatMap((s) => s.mock.calls).map((c) => JSON.stringify(c)).join("\n");
    expect(logged).not.toContain(secret);
    expect(spies[0].mock.calls.length).toBeGreaterThan(0);
  });

  describe("attachments", () => {
    it("accepts a 12,000-char CJK attachment with 2 max-length history turns (multi-byte, over 32768 bytes)", async () => {
      const history = [1, 2].map(() => ({ question: "問".repeat(200), answer: "答".repeat(1200) }));
      const body = { question: "fit?", history, attachment: { name: "jd.txt", text: "漢".repeat(12000) } };
      expect(new TextEncoder().encode(JSON.stringify(body)).byteLength).toBeGreaterThan(32768);
      const h = createHandler({ limiter: allow });
      expect((await h(post(body), env())).status).toBe(200);
    });
    it("413 for a 40,000-byte body", async () => {
      const h = createHandler({ limiter: allow });
      const r = await h(post({ question: "x", pad: "z".repeat(39900) }), env());
      expect(r.status).toBe(413);
    });
    it("413 for a body far beyond the byte hard cap, by content-length", async () => {
      const h = createHandler({ limiter: allow });
      const r = await h(post({ question: "x" }, { "content-length": "999999" }), env());
      expect(r.status).toBe(413);
    });
    it("invalid and oversized bodies consume no quota", async () => {
      const spy = vi.fn(async () => true);
      const h = createHandler({ limiter: { allow: spy } });
      const bad = new Request("https://w.example/chat", { method: "POST", headers: { origin: ORIGIN }, body: "{nope" });
      expect((await h(bad, env())).status).toBe(400);
      expect((await h(post({ question: "" }), env())).status).toBe(400);
      expect((await h(post({ question: "x", pad: "z".repeat(40000) }), env())).status).toBe(413);
      expect(spy).not.toHaveBeenCalled();
    });
    it("charges 3 with an attachment and 1 without", async () => {
      const spy = vi.fn(async (_ip: string, _cost?: number) => true);
      const h = createHandler({ limiter: { allow: spy } });
      await h(post({ question: "x", attachment: { name: "jd", text: "role" } }), env());
      await h(post({ question: "x" }), env());
      expect(spy.mock.calls).toEqual([["9.9.9.9", 3], ["9.9.9.9", 1]]);
    });
    it("never logs attachment name or text", async () => {
      const spies = (["log", "info", "warn", "error", "debug"] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
      const h = createHandler({ limiter: allow });
      await (await h(post({ question: "x", attachment: { name: "secret-name.pdf", text: "UNIQUE-JD-MARKER" } }), env())).text();
      const logged = spies.flatMap((s) => s.mock.calls).map((c) => JSON.stringify(c)).join("\n");
      expect(logged).not.toContain("UNIQUE-JD-MARKER");
      expect(logged).not.toContain("secret-name.pdf");
      expect(spies[0].mock.calls.length).toBeGreaterThan(0);
    });
  });
});
