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

  describe("attachment", () => {
    const att = { name: "jd.pdf", text: "Senior   engineer\n\n  wanted\t now  " };
    it("accepts and whitespace-collapses the text", () => {
      const r = parseRequest({ question: "hi", history: [], attachment: att });
      expect(r).toEqual({ question: "hi", history: [], attachment: { name: "jd.pdf", text: "Senior engineer wanted now" } });
    });
    it("normalises the attachment name to one clean line", () => {
      const r = parseRequest({ question: "hi", attachment: { name: "a\n\nb\u0000\tc.pdf", text: "text" } }) as { attachment: { name: string } };
      expect(r.attachment.name).toBe("a b c.pdf");
    });
    it("rejects malformed attachments", () => {
      const bad = (attachment: unknown) => parseRequest({ question: "hi", attachment });
      expect(bad("x")).toHaveProperty("error");
      expect(bad(null)).toHaveProperty("error");
      expect(bad({ name: 1, text: "t" })).toHaveProperty("error");
      expect(bad({ name: "n".repeat(121), text: "t" })).toHaveProperty("error");
      expect(bad({ name: "n", text: 5 })).toHaveProperty("error");
      expect(bad({ name: "n", text: "  \n " })).toHaveProperty("error");
      expect(bad({ name: "n", text: "t".repeat(12001) })).toHaveProperty("error");
    });
    it("accepts the exact limits", () => {
      const r = parseRequest({ question: "hi", attachment: { name: "n".repeat(120), text: "t".repeat(12000) } });
      expect(r).not.toHaveProperty("error");
    });
    it("trims history to the last 2 turns with an attachment only", () => {
      const history = Array.from({ length: 6 }, (_, i) => ({ question: `q${i}`, answer: `a${i}` }));
      const withAtt = parseRequest({ question: "hi", history, attachment: att });
      if ("error" in withAtt) throw new Error(withAtt.error);
      expect(withAtt.history.map((h) => h.question)).toEqual(["q4", "q5"]);
      const without = parseRequest({ question: "hi", history });
      if ("error" in without) throw new Error(without.error);
      expect(without.history).toHaveLength(6);
    });
  });
});
