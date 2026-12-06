import { MAX_ATTACHMENT, MAX_ATTACHMENT_NAME, PASTED_NAME } from "./chatProtocol";

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const TRUNCATED_NOTE = "Only the first part of the document was used.";

export type ExtractFailure = "too_big" | "unsupported" | "no_text" | "failed";
export type ExtractResult =
  | { ok: true; name: string; text: string; truncated: boolean }
  | { ok: false; reason: ExtractFailure };

export type Loaders = {
  pdf(buf: ArrayBuffer): Promise<string>;
  docx(buf: ArrayBuffer): Promise<string>;
};

const MESSAGES: Record<ExtractFailure, string> = {
  too_big: "Files up to 5 MB.",
  unsupported: "Attach a PDF, Word or text file, or paste the text.",
  no_text: "This PDF has no readable text. Paste the job description instead.",
  failed: "Couldn't read this file. Paste the job description instead.",
};

export function extractMessage(reason: ExtractFailure): string {
  return MESSAGES[reason];
}

// Both libraries are imported on demand so neither is in the initial bundle.
export const defaultLoaders: Loaders = {
  async pdf(buf) {
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    if (typeof Worker !== "undefined") {
      // Same-origin worker: webpack emits it as a static asset under the site's basePath.
      pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url).toString();
    }
    const task = pdfjs.getDocument({ data: new Uint8Array(buf) });
    const doc = await task.promise;
    try {
      const pages: string[] = [];
      for (let i = 1; i <= doc.numPages; i++) {
        const content = await (await doc.getPage(i)).getTextContent();
        pages.push(content.items.map((it) => ("str" in it ? it.str : "")).join(" "));
        if (pages.join(" ").length > MAX_ATTACHMENT * 2) break;
      }
      return pages.join("\n");
    } finally {
      await task.destroy();
    }
  },
  async docx(buf) {
    const mammoth = await import("mammoth/mammoth.browser");
    return (await mammoth.extractRawText({ arrayBuffer: buf })).value;
  },
};

function finish(name: string, raw: string): ExtractResult {
  const collapsed = raw.replace(/\s+/g, " ").trim();
  if (!collapsed) return { ok: false, reason: "no_text" };
  const truncated = collapsed.length > MAX_ATTACHMENT;
  return {
    ok: true,
    name: name.slice(0, MAX_ATTACHMENT_NAME),
    text: truncated ? collapsed.slice(0, MAX_ATTACHMENT) : collapsed,
    truncated,
  };
}

// jsdom's Blob lacks arrayBuffer()/text(), so fall back to FileReader.
function readFile<T extends string | ArrayBuffer>(file: File, as: "text" | "buffer"): Promise<T> {
  if (as === "text" && typeof file.text === "function") return file.text() as Promise<T>;
  if (as === "buffer" && typeof file.arrayBuffer === "function") return file.arrayBuffer() as Promise<T>;
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as T);
    r.onerror = () => reject(r.error);
    if (as === "text") r.readAsText(file);
    else r.readAsArrayBuffer(file);
  });
}

function kindOf(file: File): "pdf" | "docx" | "text" | null {
  const ext = file.name.includes(".") ? file.name.split(".").pop()!.toLowerCase() : "";
  if (ext === "pdf") return "pdf";
  if (ext === "docx") return "docx";
  if (ext === "txt" || ext === "md") return "text";
  if (ext) return null;
  const t = file.type.toLowerCase();
  if (t === "application/pdf") return "pdf";
  if (t === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") return "docx";
  if (t === "text/plain" || t === "text/markdown") return "text";
  return null;
}

export async function extractText(file: File, loaders: Loaders = defaultLoaders): Promise<ExtractResult> {
  try {
    const kind = kindOf(file);
    if (!kind) return { ok: false, reason: "unsupported" };
    if (file.size > MAX_FILE_BYTES) return { ok: false, reason: "too_big" };
    let raw: string;
    if (kind === "text") raw = await readFile<string>(file, "text");
    else raw = await loaders[kind](await readFile<ArrayBuffer>(file, "buffer"));
    return finish(file.name, raw);
  } catch {
    return { ok: false, reason: "failed" };
  }
}

export function fromPasted(text: string): ExtractResult {
  const r = finish(PASTED_NAME, text);
  return r.ok ? r : { ok: false, reason: "failed" };
}
