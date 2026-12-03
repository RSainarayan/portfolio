import { describe, it, expect } from "vitest";
import { parseRequest } from "./request";

describe("parseRequest", () => {
  it("rejects question over 200 chars", () => {
    expect(parseRequest({ question: "a".repeat(201), history: [] })).toHaveProperty("error");
  });
  it("accepts exactly 200 chars", () => {
    expect(parseRequest({ question: "a".repeat(200), history: [] })).not.toHaveProperty("error");
  });
  it("rejects empty question", () => {
    expect(parseRequest({ question: "   ", history: [] })).toHaveProperty("error");
  });
  it("rejects non-object and wrong types", () => {
    expect(parseRequest(null)).toHaveProperty("error");
    expect(parseRequest({ question: 5 })).toHaveProperty("error");
    expect(parseRequest({ question: "hi", history: "x" })).toHaveProperty("error");
  });
  it("defaults missing history to empty", () => {
    expect(parseRequest({ question: "hi" })).toEqual({ question: "hi", history: [] });
  });
  it("truncates oversized history: keeps last 6, clips lengths", () => {
    const history = Array.from({ length: 9 }, (_, i) => ({
      question: `q${i}` + "x".repeat(300),
      answer: `a${i}` + "y".repeat(2000),
    }));
    const r = parseRequest({ question: "hi", history });
    if ("error" in r) throw new Error(r.error);
    expect(r.history).toHaveLength(6);
    expect(r.history[0].question.startsWith("q3")).toBe(true);
    expect(r.history[5].question.startsWith("q8")).toBe(true);
    expect(r.history.every((h) => h.question.length === 200 && h.answer.length === 1200)).toBe(true);
  });
  it("drops malformed history entries", () => {
    const r = parseRequest({ question: "hi", history: [{ question: 1, answer: "a" }, { question: "q", answer: "a" }] });
    expect(r).toEqual({ question: "hi", history: [{ question: "q", answer: "a" }] });
  });
});
