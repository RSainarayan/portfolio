import {
  FIT_HISTORY,
  MAX_ATTACHMENT,
  MAX_ATTACHMENT_NAME,
  MAX_HISTORY,
  MAX_HISTORY_A,
  MAX_HISTORY_Q,
  MAX_QUESTION,
  type ChatAttachment,
  type ChatRequest,
} from "../../src/lib/chatProtocol";

export type { ChatRequest };

/** Names go into the prompt: one line, no control characters. */
export const cleanName = (s: string): string => s.replace(/\s+/g, " ").replace(/\p{Cc}/gu, "").trim();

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
  let attachment: ChatAttachment | undefined;
  if (b.attachment !== undefined) {
    if (typeof b.attachment !== "object" || b.attachment === null || Array.isArray(b.attachment)) {
      return { error: "attachment must be an object" };
    }
    const a = b.attachment as Record<string, unknown>;
    if (typeof a.name !== "string" || a.name.length > MAX_ATTACHMENT_NAME) return { error: "attachment name invalid" };
    if (typeof a.text !== "string") return { error: "attachment text must be a string" };
    const text = a.text.replace(/\s+/g, " ").trim();
    if (!text) return { error: "attachment text is empty" };
    if (text.length > MAX_ATTACHMENT) return { error: "attachment text too long" };
    attachment = { name: cleanName(a.name), text };
  }
  const history = rawHistory
    .filter(
      (h): h is { question: string; answer: string } =>
        typeof h === "object" &&
        h !== null &&
        typeof (h as Record<string, unknown>).question === "string" &&
        typeof (h as Record<string, unknown>).answer === "string",
    )
    .slice(-(attachment ? FIT_HISTORY : MAX_HISTORY))
    .map((h) => ({ question: h.question.slice(0, MAX_HISTORY_Q), answer: h.answer.slice(0, MAX_HISTORY_A) }));
  return attachment ? { question, history, attachment } : { question, history };
}
