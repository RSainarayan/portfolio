import {
  MAX_HISTORY,
  MAX_HISTORY_A,
  MAX_HISTORY_Q,
  MAX_QUESTION,
  type ChatRequest,
} from "../../src/lib/chatProtocol";

export type { ChatRequest };

export function parseRequest(body: unknown): ChatRequest | { error: string } {
  if (typeof body !== "object" || body === null) return { error: "body must be an object" };
  const b = body as Record<string, unknown>;
  if (typeof b.question !== "string") return { error: "question must be a string" };
  const question = b.question.trim();
  if (!question) return { error: "question is empty" };
  if (question.length > MAX_QUESTION) return { error: "question too long" };

  let rawHistory: unknown[] = [];
  if (b.history !== undefined) {
    if (!Array.isArray(b.history)) return { error: "history must be an array" };
    rawHistory = b.history;
  }
  const history = rawHistory
    .filter(
      (h): h is { question: string; answer: string } =>
        typeof h === "object" &&
        h !== null &&
        typeof (h as Record<string, unknown>).question === "string" &&
        typeof (h as Record<string, unknown>).answer === "string",
    )
    .slice(-MAX_HISTORY)
    .map((h) => ({ question: h.question.slice(0, MAX_HISTORY_Q), answer: h.answer.slice(0, MAX_HISTORY_A) }));
  return { question, history };
}
