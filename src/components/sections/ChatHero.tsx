"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Send } from "lucide-react";
import { profile } from "@/data/profile";
import { withBase } from "@/lib/site";
import { routeQuestion, topics, type Topic } from "@/lib/chat";
import { ChatAnswer } from "@/components/sections/ChatAnswers";
import { ContactLinks } from "@/components/ui/ContactLinks";
import { AiAnswer, type AiState } from "@/components/sections/AiAnswer";
import { AttachmentControls, DEFAULT_FIT_QUESTION, useAttachment } from "@/components/sections/AttachmentChip";
import { streamAnswer } from "@/lib/chatClient";
import { openSection, repoFor, showProject } from "@/lib/chatTools";
import {
  FIT_HISTORY,
  MAX_HISTORY,
  MAX_HISTORY_A,
  MAX_HISTORY_Q,
  MAX_QUESTION,
  type ChatEvent,
  type ChatTurn,
} from "@/lib/chatProtocol";

/** Parallax strength per layer, in px of travel across the viewport. */
const LAYERS = { glow: 10, mark: -14, person: 22 } as const;
const MAX_EXCHANGES = 6;
const FALLBACK = "I can answer about my work, projects, skills and how to contact me.";
const NOTE_SCRIPTED = "Answers come from my CV — no AI yet.";
const NOTE_AI =
  "AI answers (Claude Haiku, or Gemini as backup) from my CV only. Questions and attached files' text are sent to Anthropic or Google to answer; this site stores nothing.";
const FIT_FALLBACK =
  "The fit check needs the AI, which is unavailable right now. You can browse the skills and experience sections, or get in touch.";
const NOTE_FALLBACK = "Scripted answer (AI unavailable)";

interface Exchange {
  id: number;
  question: string;
  topic: Topic | null;
  /** Set for free-text questions sent to the AI worker. */
  ai?: AiState;
  /** The request carried an attached job description. */
  fit?: boolean;
}

/** Pure: applies one worker event to an answer. Page side effects live in `runTool`. */
function reduceAi(ai: AiState, e: ChatEvent): AiState {
  switch (e.type) {
    case "meta":
      return { ...ai, model: e.model };
    case "text":
      return { ...ai, text: ai.text + e.delta };
    case "trace":
      return { ...ai, trace: { cited: e.cited, ms: e.ms, tokens: e.tokens } };
    case "fit":
      return { ...ai, fit: e.items };
    case "tool": {
      if (!e.ok) return ai;
      const input = (typeof e.input === "object" && e.input !== null ? e.input : {}) as { id?: unknown };
      const tools = ai.tools.includes(e.name) ? ai.tools : [...ai.tools, e.name];
      if (e.name === "open_section") return { ...ai, tools };
      if (e.name === "show_contact") return { ...ai, tools, contact: true };
      if (e.name === "show_project") {
        const repo = repoFor(input.id);
        return repo && !ai.repos.some((r) => r.name === repo.name)
          ? { ...ai, tools, repos: [...ai.repos, repo] }
          : { ...ai, tools };
      }
      return ai;
    }
    default:
      return ai;
  }
}

/** Page side effects of a UI tool call. Called once per event, never inside a state updater. */
function runTool(e: ChatEvent) {
  if (e.type !== "tool" || !e.ok) return;
  const id = typeof e.input === "object" && e.input !== null ? (e.input as { id?: unknown }).id : undefined;
  if (e.name === "open_section") openSection(id);
  else if (e.name === "show_project") showProject(id);
}

const chipClass =
  "inline-flex min-h-11 items-center rounded-full border border-line bg-surface px-4 text-sm font-medium text-ink transition-colors duration-200 hover:border-accent hover:text-accent";

export function ChatHero() {
  const glow = useRef<HTMLDivElement>(null);
  const mark = useRef<HTMLDivElement>(null);
  const person = useRef<HTMLImageElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const last = useRef<HTMLDivElement>(null);
  const nextId = useRef(1);
  const [mounted, setMounted] = useState(false);
  const [text, setText] = useState("");
  const [log, setLog] = useState<Exchange[]>([]);
  const logRef = useRef<Exchange[]>([]);
  logRef.current = log;
  const abort = useRef<AbortController | null>(null);
  const aiMode = !!process.env.NEXT_PUBLIC_CHAT_URL;
  const att = useAttachment(() => input.current?.focus());
  const lastId = log[log.length - 1]?.id;
  const streaming = log.some((x) => x.ai?.status === "streaming");

  useEffect(() => {
    setMounted(true);
    return () => abort.current?.abort();
  }, []);

  useEffect(() => {
    const fine = window.matchMedia("(pointer: fine)").matches;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!fine || calm) return;

    let frame = 0;
    let x = 0;
    let y = 0;
    const apply = () => {
      frame = 0;
      const layers: [HTMLElement | null, number][] = [
        [glow.current, LAYERS.glow],
        [mark.current, LAYERS.mark],
        [person.current, LAYERS.person],
      ];
      for (const [el, k] of layers) {
        if (el) el.style.transform = `translate3d(${x * k}px, ${y * k * 0.6}px, 0)`;
      }
    };
    const onMove = (e: PointerEvent) => {
      x = e.clientX / window.innerWidth - 0.5;
      y = e.clientY / window.innerHeight - 0.5;
      if (!frame) frame = requestAnimationFrame(apply);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  useEffect(() => {
    if (lastId !== undefined) last.current?.scrollIntoView?.({ block: "nearest" });
  }, [lastId]);

  const ask = (question: string, topic: Topic | null) => {
    abort.current?.abort();
    const entry: Exchange = { id: nextId.current++, question, topic };
    setLog((prev) => [...prev, entry].slice(-MAX_EXCHANGES));
  };

  const patch = (id: number, f: (ai: AiState) => AiState) =>
    setLog((prev) => prev.map((x) => (x.id === id && x.ai ? { ...x, ai: f(x.ai) } : x)));

  const askAi = (url: string, raw: string) => {
    abort.current?.abort();
    const question = (raw || DEFAULT_FIT_QUESTION).slice(0, MAX_QUESTION);
    const attachment = att.attachment;
    const history: ChatTurn[] = logRef.current
      .filter((x) => x.ai?.text)
      .slice(-(attachment ? FIT_HISTORY : MAX_HISTORY))
      .map((x) => ({
        question: x.question.slice(0, MAX_HISTORY_Q),
        answer: x.ai!.text.slice(0, MAX_HISTORY_A),
      }));
    const id = nextId.current++;
    const ctrl = new AbortController();
    abort.current = ctrl;
    const ai: AiState = {
      status: "streaming",
      text: "",
      tools: [],
      repos: [],
      contact: false,
    };
    setLog((prev) => [...prev, { id, question, topic: routeQuestion(question), ai, fit: !!attachment }].slice(-MAX_EXCHANGES));
    void streamAnswer(
      url,
      { question, history, ...(attachment ? { attachment } : {}) },
      (e) => {
        runTool(e);
        patch(id, (a) => reduceAi(a, e));
      },
      ctrl.signal,
    ).then((r) => patch(id, (a) => ({ ...a, status: r })));
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const q = text.trim();
    const url = process.env.NEXT_PUBLIC_CHAT_URL;
    if (!q && !(url && att.attachment)) return;
    if (streaming || att.busy) return;
    if (url) askAi(url, q);
    else ask(q, routeQuestion(q));
    setText("");
    input.current?.focus();
  };

  const chips = mounted
    ? topics.map((t) => (
        <li key={t.id}>
          <button type="button" className={chipClass} onClick={() => ask(t.question, t.id)}>
            {t.label}
          </button>
        </li>
      ))
    : topics.map((t) => (
        <li key={t.id}>
          <a href={`#${t.sectionId}`} className={chipClass}>
            {t.label}
          </a>
        </li>
      ));

  return (
    <section aria-label="Introduction" className="chat-hero">
      <div ref={mark} className="chat-hero__watermark" aria-hidden="true">
        Sainarayan
      </div>
      <div className="chat-hero__inner">
        <div className="chat-hero__copy">
          <p className="text-lg font-semibold text-ink sm:text-xl">
            Hey, I&apos;m Sainarayan <span aria-hidden="true">👋</span>
          </p>
          <p className="text-sm text-ink-muted">{profile.name}</p>
          <h1 className="mt-2 text-balance text-[1.375rem] font-bold tracking-tight text-accent sm:text-4xl">
            {profile.headline}
          </h1>
        </div>
        <div className="chat-hero__stage">
          <div ref={glow} className="chat-hero__glow" aria-hidden="true" />
          {/* eslint-disable-next-line @next/next/no-img-element -- static export; avatar is a pre-sized webp pair */}
          <img
            ref={person}
            className="chat-hero__person"
            src={withBase("/avatar/avatar-962.webp")}
            srcSet={`${withBase("/avatar/avatar-640.webp")} 672w, ${withBase("/avatar/avatar-962.webp")} 1010w`}
            sizes="(min-width: 1024px) 420px, 70vw"
            width={1010}
            height={962}
            alt="Photo of Sainarayan Rajasekaran"
            fetchPriority="high"
            loading="eager"
            decoding="async"
          />
        </div>
        <div className="chat-hero__ask">
          {mounted ? (
            <form onSubmit={onSubmit} className="chat-hero__form">
              <label htmlFor="chat-input" className="sr-only">
                Ask a question
              </label>
              <input
                id="chat-input"
                ref={input}
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setText("");
                }}
                type="text"
                maxLength={MAX_QUESTION}
                autoComplete="off"
                placeholder="Ask me anything…"
                className="min-h-12 min-w-0 flex-1 bg-transparent px-5 text-base text-ink placeholder:text-ink-muted focus:outline-none"
              />
              <button
                type="submit"
                aria-label="Send question"
                disabled={streaming || att.busy}
                className="m-1 inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-accent text-canvas transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Send aria-hidden="true" size={18} />
              </button>
            </form>
          ) : (
            <div className="chat-hero__form" aria-hidden="true" />
          )}
          {mounted && aiMode ? <AttachmentControls state={att} /> : null}
          <ul className="mt-3 flex flex-wrap justify-center gap-2" aria-label="Topics">
            {chips}
          </ul>
        </div>
        {mounted ? (
          <div className="chat-hero__panel" data-open={log.length > 0}>
            {log.length > 0 ? (
              <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-1">
                <p className="text-xs text-ink-muted">{aiMode ? NOTE_AI : NOTE_SCRIPTED}</p>
                <button
                  type="button"
                  onClick={() => {
                    abort.current?.abort();
                    setLog([]);
                    input.current?.focus();
                  }}
                  className="inline-flex min-h-11 items-center px-2 text-sm font-medium text-accent underline underline-offset-4"
                >
                  Clear chat
                </button>
              </div>
            ) : null}
            <div
              role="log"
              aria-live="polite"
              aria-busy={streaming}
              aria-label="Chat"
              className={log.length ? "space-y-4 p-4" : undefined}
            >
              {log.map((x, i) => {
                const t = topics.find((c) => c.id === x.topic);
                return (
                  <div
                    key={x.id}
                    ref={i === log.length - 1 ? last : undefined}
                    className="chat-hero__exchange space-y-3"
                  >
                    <p className="chat-hero__bubble chat-hero__bubble--user">{x.question}</p>
                    <div className="chat-hero__bubble chat-hero__bubble--answer">
                      {x.ai && x.ai.status !== "fallback" ? (
                        <AiAnswer ai={x.ai} />
                      ) : x.ai && x.fit ? (
                        <div className="space-y-3">
                          <p>{FIT_FALLBACK}</p>
                          <ContactLinks />
                          <p className="text-xs">{NOTE_FALLBACK}</p>
                        </div>
                      ) : (
                        <>
                          {t ? (
                            <ChatAnswer topic={t.id} sectionId={t.sectionId} />
                          ) : (
                            <div className="space-y-3">
                              <p>{FALLBACK}</p>
                              <ul className="flex flex-wrap gap-2">
                                {topics.map((c) => (
                                  <li key={c.id}>
                                    <button type="button" className={chipClass} onClick={() => ask(c.question, c.id)}>
                                      {c.label}
                                    </button>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}
                          {x.ai ? <p className="mt-3 text-xs">{NOTE_FALLBACK}</p> : null}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
