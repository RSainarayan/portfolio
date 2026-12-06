import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChatHero } from "./ChatHero";
import type { ChatEvent, FitItem } from "@/lib/chatProtocol";

const lines = (events: ChatEvent[]) => events.map((e) => JSON.stringify(e) + "\n").join("");
const ok = (events: ChatEvent[]) => new Response(lines(events), { status: 200 });
const FIT_FALLBACK =
  "The fit check needs the AI, which is unavailable right now. You can browse the skills and experience sections, or get in touch.";

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_CHAT_URL", "https://chat.test/ask");
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const item = (requirement: string, status: FitItem["status"], evidence: string[] = []): FitItem => ({
  requirement,
  status,
  evidence,
});

async function paste(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: "Paste a job description" }));
  await user.type(screen.getByLabelText("Job description text"), "We need a dev");
  await user.click(screen.getByRole("button", { name: "Use this text" }));
  await screen.findByText("Pasted job description");
}

describe("ChatHero fit check", () => {
  it("shows only the last fit list and lists evidence ids in the trace", async () => {
    fetchMock.mockResolvedValue(
      ok([
        { type: "fit", items: [item("First draft req", "none")] },
        { type: "fit", items: [item("Final req", "matched", ["fact-skills-1"])] },
        { type: "trace", cited: ["fact-skills-1"], ms: { first: 1, total: 2 }, tokens: { in: 1, out: 1 } },
        { type: "done" },
      ]),
    );
    const user = userEvent.setup();
    render(<ChatHero />);
    await paste(user);
    await user.type(screen.getByLabelText("Ask a question"), "{Enter}");
    const log = screen.getByRole("log");
    expect(await within(log).findByText("Final req")).toBeInTheDocument();
    expect(within(log).queryByText("First draft req")).toBeNull();
    await user.click(within(log).getByRole("button", { name: "Facts the model cited" }));
    expect(within(log).getAllByText(/Skills — Agentic AI/).length).toBeGreaterThan(0);
  });

  it("shows the fit fallback copy with contact links, not a scripted answer, when an attached request fails", async () => {
    fetchMock.mockRejectedValue(new TypeError("network"));
    const user = userEvent.setup();
    render(<ChatHero />);
    await paste(user);
    await user.type(screen.getByLabelText("Ask a question"), "What are my skills{Enter}");
    const log = screen.getByRole("log");
    expect(await within(log).findByText(FIT_FALLBACK)).toBeInTheDocument();
    expect(within(log).getByText("Scripted answer (AI unavailable)")).toBeInTheDocument();
    expect(within(log).getByRole("link", { name: /LinkedIn/ })).toBeInTheDocument();
    expect(within(log).queryByText(/Skills —/)).toBeNull();
  });

  it("still shows the scripted answer for a failed request without an attachment", async () => {
    fetchMock.mockRejectedValue(new TypeError("network"));
    const user = userEvent.setup();
    render(<ChatHero />);
    await user.type(screen.getByLabelText("Ask a question"), "how can I contact you{Enter}");
    const log = screen.getByRole("log");
    await waitFor(() => expect(within(log).getByText("Scripted answer (AI unavailable)")).toBeInTheDocument());
    expect(within(log).queryByText(FIT_FALLBACK)).toBeNull();
  });

  it("shows the new privacy note exactly", async () => {
    fetchMock.mockResolvedValue(ok([{ type: "text", delta: "Hi" }, { type: "done" }]));
    const user = userEvent.setup();
    render(<ChatHero />);
    await user.type(screen.getByLabelText("Ask a question"), "hello{Enter}");
    await act(async () => {});
    expect(
      await screen.findByText(
        "AI answers (Claude Haiku, or Gemini as backup) from my CV only. Questions and attached files' text are sent to Anthropic or Google to answer; this site stores nothing.",
      ),
    ).toBeInTheDocument();
  });

  it("keeps the checklist with the cut-short note when a fit arrived and the stream then errored", async () => {
    fetchMock.mockResolvedValue(
      ok([{ type: "fit", items: [item("Kept req", "matched", ["fact-skills-1"])] }, { type: "error", reason: "upstream" }]),
    );
    const user = userEvent.setup();
    render(<ChatHero />);
    await paste(user);
    await user.type(screen.getByLabelText("Ask a question"), "{Enter}");
    const log = screen.getByRole("log");
    expect(await within(log).findByText("Kept req")).toBeInTheDocument();
    expect(within(log).getByText("(answer cut short)")).toBeInTheDocument();
    expect(within(log).queryByText(FIT_FALLBACK)).toBeNull();
  });
});
