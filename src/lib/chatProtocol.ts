// Shared wire types and limits for the chat worker and the site client.
// Relative imports only, no React.

export const MAX_QUESTION = 200;
export const MAX_HISTORY = 6;
export const MAX_HISTORY_Q = 200;
export const MAX_HISTORY_A = 1200;

export const MAX_ATTACHMENT = 12000;
export const MAX_ATTACHMENT_NAME = 120;
export const FIT_HISTORY = 2;
export const FIT_COST = 3;
export const PASTED_NAME = "Pasted job description";

export interface ChatTurn {
  question: string;
  answer: string;
}

export interface ChatAttachment {
  name: string;
  text: string;
}

export interface ChatRequest {
  question: string;
  history: ChatTurn[];
  attachment?: ChatAttachment;
}

export type FitStatus = "matched" | "partial" | "none";

export interface FitItem {
  requirement: string;
  status: FitStatus;
  evidence: string[];
}

export type ChatErrorReason = "limit" | "disabled" | "upstream" | "refusal" | "bad_request";

export type ChatEvent =
  | { type: "meta"; model: string }
  | { type: "passages"; items: { id: string; score: number; kw: number; vec: number }[] }
  | { type: "text"; delta: string }
  | { type: "tool"; name: string; input: unknown; ok: boolean }
  | { type: "trace"; cited: string[]; ms: { first: number; total: number }; tokens: { in: number; out: number } }
  | { type: "fit"; items: FitItem[] }
  | { type: "error"; reason: ChatErrorReason }
  | { type: "done" };
