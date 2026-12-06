import type { ChatEvent, ChatRequest } from "./chatProtocol";

/** Time to the FIRST event of any kind (the worker sends `passages` right after retrieval). */
export const FIRST_EVENT_MS = 8_000;
/** Longest silence tolerated between events once the stream has started. */
export const IDLE_MS = 20_000;
/** Hard cap for one answer (Claude ~8 s, then a Gemini fallback, worst case ~33 s). */
export const TOTAL_MS = 45_000;

export type StreamResult = "ok" | "fallback" | "partial" | "aborted";

/**
 * POSTs the question and feeds NDJSON events to `onEvent`.
 * "ok": the worker sent `done` without an error. "partial": some text (or a fit checklist) arrived but the
 * stream ended early, errored or timed out. "fallback": nothing usable arrived.
 * "aborted": the caller cancelled (not a failure; show what arrived, no note).
 */
export async function streamAnswer(
  url: string,
  req: ChatRequest,
  onEvent: (e: ChatEvent) => void,
  signal: AbortSignal,
  firstTokenMs = FIRST_EVENT_MS,
): Promise<StreamResult> {
  const ctrl = new AbortController();
  const onAbort = () => ctrl.abort();
  if (signal.aborted) ctrl.abort();
  else signal.addEventListener("abort", onAbort, { once: true });

  let gotText = false;
  let done = false;
  let failed = false;
  let guard: ReturnType<typeof setTimeout> | undefined;
  const arm = (ms: number) => {
    clearTimeout(guard);
    guard = setTimeout(() => ctrl.abort(), ms);
  };
  const cap = setTimeout(() => ctrl.abort(), TOTAL_MS);
  arm(firstTokenMs);

  const handle = (line: string): boolean => {
    if (!line.trim()) return false;
    let e: ChatEvent;
    try {
      e = JSON.parse(line) as ChatEvent;
    } catch {
      failed = true; // malformed stream
      return true;
    }
    if (typeof e !== "object" || e === null || typeof e.type !== "string") {
      failed = true;
      return true;
    }
    arm(IDLE_MS);
    if ((e.type === "text" && e.delta) || e.type === "fit") gotText = true; // a fit checklist is usable content
    if (e.type === "error") failed = true;
    if (e.type === "done") done = true;
    onEvent(e);
    return done || failed;
  };

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(req),
      signal: ctrl.signal,
    });
    if (!res.ok || !res.body) return "fallback";
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = "";
    read: for (;;) {
      const { value, done: end } = await reader.read();
      if (value) buf += decoder.decode(value, { stream: !end });
      let nl: number;
      while ((nl = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, nl);
        buf = buf.slice(nl + 1);
        if (handle(line)) break read;
      }
      if (end) {
        handle(buf);
        break;
      }
    }
    void reader.cancel().catch(() => {});
  } catch {
    // network error, abort or timeout: classified below
    failed = true;
  } finally {
    clearTimeout(guard);
    clearTimeout(cap);
    signal.removeEventListener("abort", onAbort);
  }
  if (signal.aborted) return "aborted";
  if (done && !failed) return "ok";
  return gotText ? "partial" : "fallback";
}
