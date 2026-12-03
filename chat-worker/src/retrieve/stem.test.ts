import { describe, expect, it } from "vitest";
import { buildCorpus } from "../../../src/lib/corpus";
import { bm25Search, stem, tokenize } from "./bm25";

describe("plural normalisation", () => {
  it("strips a trailing s on 4+ char tokens", () => {
    expect(stem("awards")).toBe("award");
    expect(tokenize("Awards and projects")).toEqual(["award", "project"]);
  });
  it("keeps ss/us/is endings and short tokens", () => {
    for (const w of ["class", "status", "analysis", "aws", "ios", "bus"]) expect(stem(w)).toBe(w);
  });
  it("a plural query finds the singular passage", () => {
    const hits = bm25Search(buildCorpus(), "Has he won any awards?", 8).map((h) => h.id);
    expect(hits).toContain("fact-education-4");
  });
});
