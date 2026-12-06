import { StrictMode } from "react";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChatHero } from "./ChatHero";
import { profile } from "@/data/profile";
import { buildCorpus } from "@/lib/corpus";
import type { ChatEvent } from "@/lib/chatProtocol";

const enc = new TextEncoder();
const lines = (events: ChatEvent[]) => events.map((e) => JSON.stringify(e) + "\n").join("");
const ok = (events: ChatEvent[]) => new Response(lines(events), { status: 200 });

/** A response whose body the test feeds by hand. */
function controlled() {
  let ctl!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start: (c) => void (ctl = c) });
  return {
    response: new Response(body, { status: 200 }),
    push: (events: ChatEvent[]) => ctl.enqueue(enc.encode(lines(events))),
    end: () => ctl.close(),
    fail: () => ctl.error(new DOMException("Aborted", "AbortError")),
  };
}

const URL_ = "https://chat.test/ask";
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_CHAT_URL", URL_);
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function ask(text: string) {
  const user = userEvent.setup();
  render(<ChatHero />);
  await user.type(screen.getByLabelText("Ask a question"), `${text}{Enter}`);
  return user;
}

describe("ChatHero AI mode", () => {
  it("disables send while streaming", async () => {
    const c = controlled();
    fetchMock.mockResolvedValue(c.response);
    await ask("what do you do");
    const send = screen.getByRole("button", { name: "Send question" });
    await waitFor(() => expect(send).toBeDisabled());
    await act(async () => {
      c.push([{ type: "text", delta: "Hi" }, { type: "done" }]);
      c.end();
    });
    await waitFor(() => expect(send).toBeEnabled());
  });

  it("renders text as plain text", async () => {
    fetchMock.mockResolvedValue(ok([{ type: "text", delta: "Intro <b>bold</b>\n\n- one\n- two" }, { type: "done" }]));
    await ask("tell me");
    const log = screen.getByRole("log");
    expect(await within(log).findByText("Intro <b>bold</b>")).toBeInTheDocument();
    expect(log.querySelector("b")).toBeNull();
    expect(
      within(log)
        .getAllByRole("listitem")
        .map((l) => l.textContent),
    ).toEqual(["one", "two"]);
    expect(screen.getByText(/AI answers \(Claude Haiku, or Gemini as backup\) from my CV only\./)).toHaveTextContent(
      "AI answers (Claude Haiku, or Gemini as backup) from my CV only. Questions and attached files' text are sent to Anthropic or Google to answer; this site stores nothing.",
    );
  });

  it("keeps partial text on mid-stream error", async () => {
    fetchMock.mockResolvedValue(
      ok([
        { type: "text", delta: "Half an answer" },
        { type: "error", reason: "upstream" },
      ]),
    );
    await ask("tell me");
    const log = screen.getByRole("log");
    expect(await within(log).findByText(/Half an answer/)).toBeInTheDocument();
    expect(within(log).getByText("(answer cut short)")).toBeInTheDocument();
    expect(within(log).queryByText("Scripted answer (AI unavailable)")).toBeNull();
  });

  it('trace panel collapsed by default and lists cited facts under "Facts the model cited"', async () => {
    const passage = buildCorpus().find((p) => p.kind !== "core")!;
    fetchMock.mockResolvedValue(
      ok([
        { type: "meta", model: "claude-haiku-5-5" },
        { type: "text", delta: "Answer." },
        {
          type: "trace",
          cited: [passage.id, "nope-unknown"],
          ms: { first: 321, total: 1234 },
          tokens: { in: 100, out: 20 },
        },
        { type: "done" },
      ]),
    );
    const user = await ask("tell me");
    const toggle = await screen.findByRole("button", { name: "Facts the model cited" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText(passage.text)).toBeNull();
    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText(passage.text)).toBeInTheDocument();
    expect(screen.getByText(/claude-haiku-5-5/)).toBeInTheDocument();
    expect(screen.getByText(/1234 ms/)).toBeInTheDocument();
    expect(screen.getByText(/100 in/)).toBeInTheDocument();
  });

  it('scripted fallback shows "Scripted answer (AI unavailable)"', async () => {
    fetchMock.mockResolvedValue(new Response("x", { status: 500 }));
    await ask("how can I contact you");
    const log = screen.getByRole("log");
    expect(await within(log).findByText("Scripted answer (AI unavailable)")).toBeInTheDocument();
    expect(within(log).getByRole("link", { name: /LinkedIn/ })).toBeInTheDocument();
  });

  it("without NEXT_PUBLIC_CHAT_URL free text stays scripted", async () => {
    vi.stubEnv("NEXT_PUBLIC_CHAT_URL", "");
    await ask("how can I contact you");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(within(screen.getByRole("log")).getByRole("link", { name: /LinkedIn/ })).toBeInTheDocument();
    expect(screen.getByText("Answers come from my CV — no AI yet.")).toBeInTheDocument();
    expect(screen.queryByText("Scripted answer (AI unavailable)")).toBeNull();
  });

  it("chips stay scripted in AI mode", async () => {
    const user = userEvent.setup();
    render(<ChatHero />);
    await user.click(screen.getByRole("button", { name: "Skills" }));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("email never in request body", async () => {
    fetchMock.mockResolvedValue(ok([{ type: "text", delta: "Fine." }, { type: "done" }]));
    const user = await ask("first question");
    await screen.findByText("Fine.");
    await user.type(screen.getByLabelText("Ask a question"), "second question{Enter}");
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    for (const [url, init] of fetchMock.mock.calls) {
      expect(url).toBe(URL_);
      const body = String((init as RequestInit).body);
      const { user: u, domain: d } = profile.email;
      // Boolean checks so a failure never prints the address.
      expect(body.includes(u)).toBe(false);
      expect(body.includes(d)).toBe(false);
      expect(body.includes(`${u}@${d}`)).toBe(false);
    }
    const second = JSON.parse(String((fetchMock.mock.calls[1][1] as RequestInit).body));
    expect(second.question).toBe("second question");
    expect(second.history).toEqual([{ question: "first question", answer: "Fine." }]);
  });

  it("open_section scrolls to the section, instantly under reduced motion; unknown ids are ignored", async () => {
    const target = document.createElement("section");
    target.id = "projects";
    document.body.append(target);
    const scroll = vi.fn();
    target.scrollIntoView = scroll;
    vi.spyOn(window, "matchMedia").mockImplementation(
      (q: string) =>
        ({
          matches: q.includes("reduce"),
          media: q,
          addEventListener() {},
          removeEventListener() {},
        }) as unknown as MediaQueryList,
    );
    fetchMock.mockResolvedValue(
      ok([
        { type: "text", delta: "See below." },
        { type: "tool", name: "open_section", input: { id: "nonsense" }, ok: true },
        { type: "tool", name: "open_section", input: { id: "projects" }, ok: true },
        { type: "done" },
      ]),
    );
    await ask("show projects");
    await waitFor(() => expect(scroll).toHaveBeenCalledTimes(1));
    expect(scroll).toHaveBeenCalledWith({ behavior: "auto", block: "start" });
    target.remove();
  });

  it("show_contact renders the contact links inside the answer", async () => {
    fetchMock.mockResolvedValue(
      ok([
        { type: "text", delta: "Here you go." },
        { type: "tool", name: "show_contact", input: {}, ok: true },
        { type: "done" },
      ]),
    );
    await ask("contact");
    const log = screen.getByRole("log");
    expect(await within(log).findByRole("link", { name: /LinkedIn/ })).toBeInTheDocument();
    expect(within(log).getByRole("link", { name: /GitHub/ })).toBeInTheDocument();
  });

  it("UI tool side effects fire exactly once per event, also under StrictMode", async () => {
    const projects = document.createElement("section");
    projects.id = "projects";
    const card = document.createElement("div");
    card.dataset.project = "fisher-app";
    projects.append(card);
    const about = document.createElement("section");
    about.id = "about";
    document.body.append(projects, about);
    const scrollProjects = vi.fn();
    const scrollAbout = vi.fn();
    projects.scrollIntoView = scrollProjects;
    about.scrollIntoView = scrollAbout;
    const add = vi.spyOn(card.classList, "add");
    const slug = (await import("@/data/projects")).projects[0].slug;
    card.dataset.project = slug;
    fetchMock.mockResolvedValue(
      ok([
        { type: "text", delta: "Look." },
        { type: "tool", name: "open_section", input: { id: "about" }, ok: true },
        { type: "tool", name: "show_project", input: { id: `project-${slug}` }, ok: true },
        { type: "done" },
      ]),
    );
    const user = userEvent.setup();
    render(
      <StrictMode>
        <ChatHero />
      </StrictMode>,
    );
    await user.type(screen.getByLabelText("Ask a question"), "show me{Enter}");
    await waitFor(() => expect(scrollAbout).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(scrollProjects).toHaveBeenCalledTimes(1));
    expect(add).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    projects.remove();
    about.remove();
  });

  it("a user cancellation (chip click mid-stream) keeps the text and shows no failure note", async () => {
    const c = controlled();
    fetchMock.mockImplementation(async (_u: unknown, init: RequestInit) => {
      init.signal?.addEventListener("abort", () => c.fail());
      return c.response;
    });
    const user = await ask("tell me more");
    await act(async () => {
      c.push([{ type: "text", delta: "Partial words" }]);
    });
    await screen.findByText("Partial words");
    await user.click(screen.getByRole("button", { name: "Skills" }));
    const log = screen.getByRole("log");
    await waitFor(() => expect(log).toHaveAttribute("aria-busy", "false"));
    expect(within(log).getByText("Partial words")).toBeInTheDocument();
    expect(within(log).queryByText("Scripted answer (AI unavailable)")).toBeNull();
    expect(within(log).queryByText("(answer cut short)")).toBeNull();
  });

  it("aria-busy is on the log while streaming", async () => {
    const c = controlled();
    fetchMock.mockResolvedValue(c.response);
    await ask("hello there");
    await waitFor(() => expect(screen.getByRole("log")).toHaveAttribute("aria-busy", "true"));
    await act(async () => {
      c.push([{ type: "done" }]);
      c.end();
    });
    await waitFor(() => expect(screen.getByRole("log")).toHaveAttribute("aria-busy", "false"));
  });
});
