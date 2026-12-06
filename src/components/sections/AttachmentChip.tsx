"use client";

import { useRef, useState } from "react";
import { FileText, Paperclip, X } from "lucide-react";
import { type ChatAttachment } from "@/lib/chatProtocol";
import { extractMessage, extractText, fromPasted, TRUNCATED_NOTE, type ExtractResult } from "@/lib/extractText";

export const DEFAULT_FIT_QUESTION = "Does Sainarayan fit this role?";

interface Chip {
  name: string;
  size?: number;
  attachment: ChatAttachment;
}

/** One attachment at a time, held in memory only. A stale extraction never overwrites a newer choice. */
export function useAttachment(onDone?: () => void) {
  const [chip, setChip] = useState<Chip | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [attached, setAttached] = useState("");
  const ticket = useRef(0);

  const settle = (r: ExtractResult, size?: number) => {
    if (r.ok) {
      setChip({ name: r.name, size, attachment: { name: r.name, text: r.text } });
      setAttached(`Attached ${r.name}`);
      setMessage(r.truncated ? TRUNCATED_NOTE : "");
    } else {
      setChip(null);
      setAttached("");
      setMessage(extractMessage(r.reason));
    }
  };

  return {
    attachment: chip?.attachment,
    chip,
    busy,
    message,
    attached,
    async attachFile(file: File) {
      const mine = ++ticket.current;
      setChip(null);
      setAttached("");
      setMessage("");
      setBusy(true);
      const r = await extractText(file);
      if (mine !== ticket.current) return;
      setBusy(false);
      settle(r, file.size);
    },
    usePasted(text: string) {
      ticket.current++;
      setBusy(false);
      settle(fromPasted(text));
      onDone?.();
    },
    remove() {
      ticket.current++;
      setBusy(false);
      setChip(null);
      setAttached("");
      setMessage("");
      onDone?.();
    },
    cancelPaste() {
      onDone?.();
    },
  };
}

function formatSize(n: number): string {
  return n >= 1024 * 1024 ? `${(n / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
}

const btn =
  "inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-surface px-4 text-sm font-medium text-ink transition-colors duration-200 hover:border-accent hover:text-accent";

export function AttachmentControls({ state }: { state: ReturnType<typeof useAttachment> }) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [pasting, setPasting] = useState(false);
  const [draft, setDraft] = useState("");
  const { chip, busy, message, attached } = state;

  return (
    <div className="mt-3 space-y-2">
      <div className="flex flex-wrap items-center justify-center gap-2">
        <input
          ref={fileInput}
          type="file"
          accept=".pdf,.docx,.txt,.md"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void state.attachFile(f);
          }}
        />
        <button type="button" className={btn} aria-label="Attach a job description" onClick={() => fileInput.current?.click()}>
          <Paperclip aria-hidden="true" size={16} />
          <span aria-hidden="true">Attach</span>
        </button>
        <button type="button" className={btn} aria-expanded={pasting} onClick={() => setPasting((v) => !v)}>
          Paste a job description
        </button>
        {chip ? (
          <span className="inline-flex min-h-11 items-center gap-2 rounded-full border border-accent bg-surface pl-4 text-sm text-ink">
            <FileText aria-hidden="true" size={16} />
            <span className="max-w-48 truncate">{chip.name}</span>
            {chip.size !== undefined ? <span className="text-ink-muted">{formatSize(chip.size)}</span> : null}
            <button
              type="button"
              aria-label="Remove attachment"
              onClick={state.remove}
              className="inline-flex size-11 items-center justify-center rounded-full text-ink-muted hover:text-accent"
            >
              <X aria-hidden="true" size={16} />
            </button>
          </span>
        ) : null}
      </div>
      {pasting ? (
        <div className="space-y-2">
          <label htmlFor="jd-paste" className="sr-only">
            Job description text
          </label>
          <textarea
            id="jd-paste"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={6}
            className="w-full rounded-2xl border border-line bg-surface p-3 text-base text-ink focus:outline-none"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              className={btn}
              onClick={() => {
                setPasting(false);
                setDraft("");
                state.cancelPaste();
              }}
            >
              Cancel
            </button>
            <button
              type="button"
              className={btn}
              disabled={!draft.trim()}
              onClick={() => {
                state.usePasted(draft);
                setPasting(false);
                setDraft("");
              }}
            >
              Use this text
            </button>
          </div>
        </div>
      ) : null}
      <div role="status" aria-live="polite" className="min-h-5 text-center text-xs text-ink-muted">
        {busy ? (
          "Reading the file…"
        ) : (
          <>
            {attached ? <span className="sr-only">{attached}</span> : null}
            {message ? <span>{message}</span> : null}
          </>
        )}
      </div>
    </div>
  );
}

