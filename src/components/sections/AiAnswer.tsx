import type { ReactNode } from "react";
import type { GithubRepo } from "@/lib/corpus";
import { ContactLinks } from "@/components/ui/ContactLinks";
import { ExternalLink } from "@/components/ui/ExternalLink";
import { FitChecklist } from "@/components/sections/FitChecklist";
import type { FitItem } from "@/lib/chatProtocol";
import { HowIAnswered, type Trace } from "@/components/sections/HowIAnswered";

export interface AiState {
  status: "streaming" | "ok" | "partial" | "fallback" | "aborted";
  text: string;
  model?: string;
  tools: string[];
  repos: GithubRepo[];
  contact: boolean;
  trace?: Trace;
  /** The latest fit list from the worker; only the last `fit` event is kept. */
  fit?: FitItem[];
}

type Block = { kind: "p"; text: string } | { kind: "ul"; items: string[] };

/** Plain-text structure only: paragraphs and `- ` list items. Nothing is parsed as markup. */
export function parseBlocks(text: string): Block[] {
  const blocks: Block[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) blocks.push({ kind: "p", text: para.join(" ") });
    para = [];
  };
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line) flush();
    else if (line.startsWith("- ")) {
      flush();
      const last = blocks[blocks.length - 1];
      if (last?.kind === "ul") last.items.push(line.slice(2).trim());
      else blocks.push({ kind: "ul", items: [line.slice(2).trim()] });
    } else para.push(line);
  }
  flush();
  return blocks;
}

function RepoCard({ repo }: { repo: GithubRepo }): ReactNode {
  return (
    <div className="chat-repo">
      <p className="font-semibold text-ink">{repo.name}</p>
      {repo.description ? <p>{repo.description}</p> : null}
      {repo.languages.length ? <p className="text-xs">{repo.languages.join(" · ")}</p> : null}
      {repo.url.startsWith("https://github.com/") ? (
        <ExternalLink
          href={repo.url}
          className="inline-flex items-center gap-1 text-sm font-medium text-accent underline underline-offset-4"
        >
          View on GitHub
        </ExternalLink>
      ) : null}
    </div>
  );
}

export function AiAnswer({ ai }: { ai: AiState }) {
  const blocks = parseBlocks(ai.text);
  return (
    <div className="space-y-3">
      {blocks.map((b, i) =>
        b.kind === "p" ? (
          <p key={i}>{b.text}</p>
        ) : (
          <ul key={i} className="list-disc space-y-1 pl-5">
            {b.items.map((it, j) => (
              <li key={j}>{it}</li>
            ))}
          </ul>
        ),
      )}
      {ai.status === "streaming" && !ai.text ? <p aria-hidden="true">…</p> : null}
      {ai.status === "aborted" && !ai.text ? <p className="text-xs">(stopped)</p> : null}
      {ai.status === "partial" ? <p className="text-xs">(answer cut short)</p> : null}
      {ai.fit ? <FitChecklist items={ai.fit} /> : null}
      {ai.repos.map((r) => (
        <RepoCard key={r.name} repo={r} />
      ))}
      {ai.contact ? <ContactLinks /> : null}
      {ai.trace && ai.status !== "streaming" ? (
        <HowIAnswered trace={ai.trace} model={ai.model} tools={ai.tools} />
      ) : null}
    </div>
  );
}
