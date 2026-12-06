import { MAX_ATTACHMENT, MAX_ATTACHMENT_NAME, PASTED_NAME } from "./chatProtocol";

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const EXTRACT_TIMEOUT_MS = 20000;
export const MAX_PDF_PAGES = 100;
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
    const task = pdfjs.getDocument({ data: new Uint8Array(buf), verbosity: 0 });
    try {
      const doc = await task.promise;
      const pages: string[] = [];
      let len = 0;
      for (let i = 1; i <= Math.min(doc.numPages, MAX_PDF_PAGES) && len <= MAX_ATTACHMENT * 2; i++) {
        const content = await (await doc.getPage(i)).getTextContent();
        const t = content.items.map((it) => ("str" in it ? it.str : "")).join(" ");
        pages.push(t);
        len += t.length + 1;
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

// Cut at a limit without splitting a surrogate pair.
function cut(s: string, n: number): string {
  if (s.length <= n) return s;
  const c = s.charCodeAt(n - 1);
  return s.slice(0, c >= 0xd800 && c <= 0xdbff ? n - 1 : n);
}

function finish(name: string, raw: string, empty: ExtractFailure): ExtractResult {
  const collapsed = raw.replace(/\s+/g, " ").trim();
  if (!collapsed) return { ok: false, reason: empty };
  const truncated = collapsed.length > MAX_ATTACHMENT;
  return {
    ok: true,
    name: cut(name, MAX_ATTACHMENT_NAME),
    text: cut(collapsed, MAX_ATTACHMENT),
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
    const work = async () => {
      if (kind === "text") return readFile<string>(file, "text");
      return loaders[kind](await readFile<ArrayBuffer>(file, "buffer"));
    };
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), EXTRACT_TIMEOUT_MS);
    });
    try {
      const raw = await Promise.race([work(), timeout]);
      if (raw === null) return { ok: false, reason: "failed" };
      return finish(file.name, raw, kind === "pdf" ? "no_text" : "failed");
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return { ok: false, reason: "failed" };
  }
}

export function fromPasted(text: string): ExtractResult {
  const r = finish(PASTED_NAME, text, "failed");
  return r.ok ? r : { ok: false, reason: "failed" };
}
