import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  EXTRACT_TIMEOUT_MS,
  MAX_FILE_BYTES,
  TRUNCATED_NOTE,
  extractMessage,
  extractText,
  fromPasted,
  type Loaders,
} from "./extractText";

function file(name: string, content: string | Uint8Array = "x", type = ""): File {
  return new File([content as BlobPart], name, { type });
}
function loaders(over: Partial<Loaders> = {}): Loaders {
  return { pdf: vi.fn(async () => "pdf text"), docx: vi.fn(async () => "docx text"), ...over };
}
const fx = (n: string) => {
  const buf = readFileSync(join(__dirname, "../test/fixtures/jd", n));
  return new File([new Uint8Array(buf)], n);
};

afterEach(() => vi.useRealTimers());

describe("extractText (unit)", () => {
  it("reads txt and md, collapsing whitespace", async () => {
    const l = loaders();
    expect(await extractText(file("a.txt", "a  b\n\n c"), l)).toEqual({ ok: true, name: "a.txt", text: "a b c", truncated: false });
    const md = await extractText(file("b.MD", "# hi"), l);
    expect(md).toMatchObject({ ok: true, text: "# hi" });
    expect(l.pdf).not.toHaveBeenCalled();
  });
  it("caps at 12000 chars and flags truncation", async () => {
    const r = await extractText(file("a.txt", "a".repeat(13000)), loaders());
    expect(r).toMatchObject({ ok: true, truncated: true });
    if (r.ok) expect(r.text.length).toBe(12000);
  });
  it("uses the pdf loader; empty text is no_text", async () => {
    const l = loaders();
    expect(await extractText(file("a.pdf"), l)).toMatchObject({ ok: true, text: "pdf text" });
    expect(l.pdf).toHaveBeenCalled();
    expect(await extractText(file("a.pdf"), loaders({ pdf: async () => "  \n " }))).toEqual({ ok: false, reason: "no_text" });
  });
  it("uses the docx loader", async () => {
    const l = loaders();
    expect(await extractText(file("a.docx"), l)).toMatchObject({ ok: true, text: "docx text" });
    expect(l.docx).toHaveBeenCalled();
  });
  it("falls back to MIME when the extension is missing", async () => {
    expect(await extractText(file("resume", "x", "application/pdf"), loaders())).toMatchObject({ ok: true, text: "pdf text" });
    expect(await extractText(file("notes", "hello", "text/plain"), loaders())).toMatchObject({ ok: true, text: "hello" });
  });
  it("refuses unsupported types", async () => {
    for (const n of ["a.png", "a.xlsx", "noext"]) {
      expect(await extractText(file(n), loaders())).toEqual({ ok: false, reason: "unsupported" });
    }
  });
  it("refuses files over 5 MB without calling a loader", async () => {
    const l = loaders();
    const big = file("a.pdf", new Uint8Array(MAX_FILE_BYTES + 1));
    expect(await extractText(big, l)).toEqual({ ok: false, reason: "too_big" });
    expect(l.pdf).not.toHaveBeenCalled();
  });
  it("never rejects when a loader throws", async () => {
    const boom = loaders({ pdf: async () => { throw new Error("x"); }, docx: async () => { throw new Error("y"); } });
    expect(await extractText(file("a.pdf"), boom)).toEqual({ ok: false, reason: "failed" });
    expect(await extractText(file("a.docx"), boom)).toEqual({ ok: false, reason: "failed" });
  });
  it("truncates long names to 120 chars", async () => {
    const r = await extractText(file("n".repeat(200) + ".txt", "hi"), loaders());
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.name.length).toBe(120);
  });
  it("handles pasted text", () => {
    expect(fromPasted("  a\n\nb ")).toEqual({ ok: true, name: "Pasted job description", text: "a b", truncated: false });
    expect(fromPasted("   ")).toEqual({ ok: false, reason: "failed" });
    const r = fromPasted("a".repeat(13000));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.truncated).toBe(true);
      expect(r.text.length).toBe(12000);
    }
  });
  it("does not split a surrogate pair at the cap", async () => {
    const r = await extractText(file("a.txt", "a".repeat(11999) + "\u{1F600}" + "b"), loaders());
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.text).toBe("a".repeat(11999));
  });
  it("accepts exactly 5 MB", async () => {
    const r = await extractText(file("a.pdf", new Uint8Array(MAX_FILE_BYTES)), loaders());
    expect(r).toMatchObject({ ok: true });
  });
  it("empty txt or docx is failed, not no_text", async () => {
    expect(await extractText(file("a.txt", "  "), loaders())).toEqual({ ok: false, reason: "failed" });
    expect(await extractText(file("a.docx"), loaders({ docx: async () => "" }))).toEqual({ ok: false, reason: "failed" });
  });
  it("times out a loader that never resolves", async () => {
    vi.useFakeTimers();
    const p = extractText(file("a.pdf"), loaders({ pdf: () => new Promise<string>(() => {}) }));
    await vi.advanceTimersByTimeAsync(EXTRACT_TIMEOUT_MS + 1);
    expect(await p).toEqual({ ok: false, reason: "failed" });
  });
  it("has the exact copy", () => {
    expect(extractMessage("too_big")).toBe("Files up to 5 MB.");
    expect(extractMessage("unsupported")).toBe("Attach a PDF, Word or text file, or paste the text.");
    expect(extractMessage("no_text")).toBe("This PDF has no readable text. Paste the job description instead.");
    expect(extractMessage("failed")).toBe("Couldn't read this file. Paste the job description instead.");
    expect(TRUNCATED_NOTE).toBe("Only the first part of the document was used.");
  });
});

describe("extractText (real libraries, Node)", () => {
  it("reads a text-layer PDF", async () => {
    const r = await extractText(fx("text.pdf"));
    expect(r).toMatchObject({ ok: true });
    if (r.ok) expect(r.text).toContain("Requires TypeScript and React experience");
  });
  it("reports no_text for an image-only PDF", async () => {
    expect(await extractText(fx("image-only.pdf"))).toEqual({ ok: false, reason: "no_text" });
  });
  it("fails cleanly on a corrupt PDF", async () => {
    expect(await extractText(fx("corrupt.pdf"))).toEqual({ ok: false, reason: "failed" });
  });
  it("fails cleanly on a corrupt docx", async () => {
    const r = await extractText(new File([new Uint8Array([1, 2, 3, 4])], "bad.docx"));
    expect(r).toEqual({ ok: false, reason: "failed" });
  });
  it("reads a docx", async () => {
    const r = await extractText(fx("role.docx"));
    expect(r).toMatchObject({ ok: true });
    if (r.ok) expect(r.text).toContain("Requires TypeScript and React experience");
  });
});
