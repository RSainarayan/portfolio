import { FIT_COST, type ChatEvent, ChatErrorReason, ChatRequest } from "../../src/lib/chatProtocol";
import { chooseLimiter, type Limiter } from "./limits";
import type { LimiterDO } from "./limiterDO";
import { liveAnswer } from "./answer";
import { parseRequest } from "./request";

export { LimiterDO } from "./limiterDO";

// Body cap. MAX_BODY bounds the decoded JSON text (UTF-16 length); a 12,000-char CJK
// attachment is ~36 KB of UTF-8, so a byte cap alone would reject valid requests.
// MAX_BYTES (4 bytes per char) is the hard memory bound on what we read.
const MAX_BODY = 32768;
const MAX_BYTES = MAX_BODY * 4;

export interface Env {
  ANTHROPIC_API_KEY: string;
  GEMINI_API_KEY: string;
  CHAT_ENABLED: string;
  CHAT_PRIMARY: string;
  ALLOW_LOCALHOST?: string;
  LIMITER?: string; // "do" (default, fail closed) | "memory" (tests/dev only)
  LIMITER_DO?: DurableObjectNamespace<LimiterDO>;
  AI?: Ai; // optional: without AI + VECTORS, retrieval is keyword-only
  VECTORS?: VectorizeIndex;
}

/** Seam: retrieval + model runners plug in here (see answer.ts). */
export type AnswerFn = (req: ChatRequest, env: Env, signal: AbortSignal) => AsyncIterable<ChatEvent>;

export const stubAnswer: AnswerFn = async function* () {
  yield { type: "error", reason: "upstream" };
  yield { type: "done" };
};

const SITE_ORIGIN = "https://rsainarayan.github.io";
const LOCAL_ORIGIN = "http://localhost:3000";

function allowedOrigin(origin: string | null, env: Env): string | null {
  if (origin === SITE_ORIGIN) return origin;
  if (origin === LOCAL_ORIGIN && env.ALLOW_LOCALHOST === "1") return origin;
  return null;
}

const enc = new TextEncoder();
const line = (e: ChatEvent) => enc.encode(JSON.stringify(e) + "\n");

function errorResponse(status: number, reason: ChatErrorReason, cors: Record<string, string>): Response {
  const body = [{ type: "error", reason }, { type: "done" }].map((e) => JSON.stringify(e)).join("\n") + "\n";
  return new Response(body, { status, headers: { ...cors, "content-type": "application/x-ndjson" } });
}

export interface HandlerDeps {
  answer?: AnswerFn;
  limiter?: Limiter;
}

export function createHandler(deps: HandlerDeps = {}) {
  const answer = deps.answer ?? stubAnswer;

  return async function handle(request: Request, env: Env): Promise<Response> {
    const started = Date.now();
    const log = (status: number) => console.log(JSON.stringify({ status, ms: Date.now() - started }));
    const origin = request.headers.get("origin");
    const allowed = allowedOrigin(origin, env);
    const cors: Record<string, string> = allowed
      ? { "access-control-allow-origin": allowed, vary: "origin" }
      : { vary: "origin" };

    try {
      if (request.method === "OPTIONS") {
        log(204);
        return new Response(null, {
          status: 204,
          headers: {
            ...cors,
            ...(allowed
              ? {
                  "access-control-allow-methods": "POST, OPTIONS",
                  "access-control-allow-headers": "content-type",
                  "access-control-max-age": "86400",
                }
              : {}),
          },
        });
      }

      if (new URL(request.url).pathname !== "/chat") {
        log(404);
        return new Response("not found", { status: 404, headers: cors });
      }
      if (request.method !== "POST") {
        log(405);
        return new Response("method not allowed", { status: 405, headers: { ...cors, allow: "POST, OPTIONS" } });
      }
      // Browsers always send Origin on cross-origin POST; reject any other origin.
      if (origin !== null && !allowed) {
        log(403);
        return new Response("forbidden", { status: 403, headers: cors });
      }

      if (env.CHAT_ENABLED !== "1") {
        log(503);
        return errorResponse(503, "disabled", cors);
      }

      const limiter = deps.limiter ?? chooseLimiter(env);
      if (!limiter) {
        log(503);
        return errorResponse(503, "disabled", cors); // limiter binding missing: fail closed
      }

      // Read and validate the body before charging the limiter, so the cost is known
      // and invalid/oversized requests consume no quota.
      const declared = Number(request.headers.get("content-length") ?? 0);
      if (declared > MAX_BYTES) {
        log(413);
        return errorResponse(413, "bad_request", cors);
      }
      const raw = new Uint8Array(await request.arrayBuffer());
      if (raw.byteLength > MAX_BYTES) {
        log(413);
        return errorResponse(413, "bad_request", cors);
      }
      const text = new TextDecoder().decode(raw);
      if (text.length > MAX_BODY) {
        log(413);
        return errorResponse(413, "bad_request", cors);
      }
      let parsed: ReturnType<typeof parseRequest>;
      try {
        parsed = parseRequest(JSON.parse(text));
      } catch {
        parsed = { error: "invalid json" };
      }
      if ("error" in parsed) {
        log(400);
        return errorResponse(400, "bad_request", cors);
      }

      const ip = request.headers.get("cf-connecting-ip") || "unknown";
      if (!(await limiter.allow(ip, parsed.attachment ? FIT_COST : 1))) {
        log(429);
        return errorResponse(429, "limit", cors);
      }

      const abort = new AbortController();
      const events = answer(parsed, env, abort.signal);
      const stream = new ReadableStream<Uint8Array>({
        async start(controller) {
          try {
            for await (const e of events) {
              if (abort.signal.aborted) break; // client left; return() on the generator stops upstream work
              controller.enqueue(line(e));
            }
          } catch {
            if (!abort.signal.aborted) {
              controller.enqueue(line({ type: "error", reason: "upstream" }));
              controller.enqueue(line({ type: "done" }));
            }
          }
          if (!abort.signal.aborted) controller.close();
          log(200);
        },
        cancel() {
          abort.abort();
        },
      });
      return new Response(stream, { status: 200, headers: { ...cors, "content-type": "application/x-ndjson" } });
    } catch {
      log(500);
      return errorResponse(500, "upstream", cors);
    }
  };
}

const handler = createHandler({ answer: liveAnswer });

export default {
  fetch: (request: Request, env: Env) => handler(request, env),
};
