"use client";

import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import { buildCorpus } from "@/lib/corpus";

export interface Trace {
  cited: string[];
  ms: { first: number; total: number };
  tokens: { in: number; out: number };
}

let byId: Map<string, string> | null = null;
function passageText(id: string): string | undefined {
  byId ??= new Map(buildCorpus().map((p) => [p.id, p.text]));
  return byId.get(id);
}

/** Collapsed-by-default panel listing the facts the model cited, plus model, timing and tokens. */
export function HowIAnswered({ trace, model, tools }: { trace: Trace; model?: string; tools: string[] }) {
  const [open, setOpen] = useState(false);
  const panel = useId();
  const facts = trace.cited.flatMap((id) => {
    const text = passageText(id);
    return text ? [{ id, text }] : [];
  });
  const meta = [
    model,
    `${trace.ms.total} ms (first words ${trace.ms.first} ms)`,
    `${trace.tokens.in} in / ${trace.tokens.out} out tokens`,
  ].filter(Boolean);

  return (
    <div className="chat-trace">
      <button
        type="button"
        className="chat-trace__toggle"
        aria-expanded={open}
        aria-controls={panel}
        onClick={() => setOpen((v) => !v)}
      >
        <ChevronDown aria-hidden="true" size={14} className="chat-trace__chevron" data-open={open} />
        Facts the model cited
      </button>
      {open ? (
        <div id={panel} className="chat-trace__body">
          {facts.length ? (
            <ul className="list-disc space-y-1 pl-5">
              {facts.map((f) => (
                <li key={f.id}>{f.text}</li>
              ))}
            </ul>
          ) : (
            <p>No facts cited.</p>
          )}
          {tools.length ? <p>Tools called: {tools.join(", ")}</p> : null}
          <p>{meta.join(" · ")}</p>
        </div>
      ) : null}
    </div>
  );
}
