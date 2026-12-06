import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChatHero } from "./ChatHero";
import { extractText, fromPasted } from "@/lib/extractText";
import { streamAnswer } from "@/lib/chatClient";

vi.mock("@/lib/extractText", async (orig) => ({
  ...(await orig<typeof import("@/lib/extractText")>()),
  extractText: vi.fn(),
  fromPasted: vi.fn(),
}));
vi.mock("@/lib/chatClient", () => ({ streamAnswer: vi.fn() }));

const extract = vi.mocked(extractText);
const pasted = vi.mocked(fromPasted);
const stream = vi.mocked(streamAnswer);

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_CHAT_URL", "https://chat.test/ask");
  stream.mockResolvedValue("ok");
  pasted.mockImplementation((t) => ({ ok: true, name: "Pasted job description", text: t, truncated: false }));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

const file = (name = "jd.pdf", size = 2048) => {
  const f = new File(["x"], name, { type: "application/pdf" });
  Object.defineProperty(f, "size", { value: size });
  return f;
};
const okResult = (name = "jd.pdf", text = "Role text", truncated = false) =>
  ({ ok: true, name, text, truncated }) as const;

async function attach(user: ReturnType<typeof userEvent.setup>, f = file()) {
  const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
  await user.upload(input, f);
}

describe("ChatHero attachments", () => {
  it("shows no attach controls in scripted mode", () => {
    vi.stubEnv("NEXT_PUBLIC_CHAT_URL", "");
    render(<ChatHero />);
    expect(screen.queryByRole("button", { name: "Attach a job description" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Paste a job description" })).toBeNull();
  });

  it("opens a file input with the accepted types from the paperclip", async () => {
    const user = userEvent.setup();
    render(<ChatHero />);
    const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
    expect(input.accept).toBe(".pdf,.docx,.txt,.md");
    const click = vi.spyOn(input, "click");
    await user.click(screen.getByRole("button", { name: "Attach a job description" }));
    expect(click).toHaveBeenCalled();
  });

  it("shows a chip with name and size, and removes it", async () => {
    extract.mockResolvedValue(okResult());
    const user = userEvent.setup();
    render(<ChatHero />);
    await attach(user);
    expect(await screen.findByText("jd.pdf")).toBeInTheDocument();
    expect(screen.getByText(/2 KB/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Remove attachment" }));
    expect(screen.queryByText("jd.pdf")).toBeNull();
  });

  it("creates a chip from pasted text", async () => {
    const user = userEvent.setup();
    render(<ChatHero />);
    await user.click(screen.getByRole("button", { name: "Paste a job description" }));
    await user.type(screen.getByLabelText("Job description text"), "We need a dev");
    await user.click(screen.getByRole("button", { name: "Use this text" }));
    expect(pasted).toHaveBeenCalledWith("We need a dev");
    expect(await screen.findByText("Pasted job description")).toBeInTheDocument();
    expect(screen.queryByLabelText("Job description text")).toBeNull();
  });

  it("cancels the paste panel", async () => {
    const user = userEvent.setup();
    render(<ChatHero />);
    await user.click(screen.getByRole("button", { name: "Paste a job description" }));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByLabelText("Job description text")).toBeNull();
  });

  it("sends the default question and the attachment when input is empty", async () => {
    extract.mockResolvedValue(okResult("jd.pdf", "Role text"));
    const user = userEvent.setup();
    render(<ChatHero />);
    await attach(user);
    await screen.findByText("jd.pdf");
    await user.click(screen.getByRole("button", { name: "Send question" }));
    expect(stream).toHaveBeenCalledTimes(1);
    expect(stream.mock.calls[0][1]).toMatchObject({
      question: "Does Sainarayan fit this role?",
      attachment: { name: "jd.pdf", text: "Role text" },
    });
  });

  it("notes truncation in a polite status region", async () => {
    extract.mockResolvedValue(okResult("jd.pdf", "t", true));
    const user = userEvent.setup();
    render(<ChatHero />);
    await attach(user);
    const note = await screen.findByText("Only the first part of the document was used.");
    expect(note.closest("[role=status]")).toHaveAttribute("aria-live", "polite");
  });

  it("shows the mapped message on failure, with no chip and nothing sent", async () => {
    extract.mockResolvedValue({ ok: false, reason: "no_text" });
    const user = userEvent.setup();
    render(<ChatHero />);
    await attach(user);
    expect(await screen.findByText("This PDF has no readable text. Paste the job description instead.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remove attachment" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Send question" }));
    expect(stream).not.toHaveBeenCalled();
  });

  it("shows a busy state and disables send while extracting", async () => {
    let done!: (r: ReturnType<typeof okResult>) => void;
    extract.mockReturnValue(new Promise((r) => (done = r)));
    const user = userEvent.setup();
    render(<ChatHero />);
    await attach(user);
    expect(await screen.findByText("Reading the file…")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send question" })).toBeDisabled();
    await act(async () => done(okResult()));
    await waitFor(() => expect(screen.getByRole("button", { name: "Send question" })).toBeEnabled());
  });

  it("keeps the chip after an answer, resends it, and drops it on remove", async () => {
    extract.mockResolvedValue(okResult("jd.pdf", "Role text"));
    const user = userEvent.setup();
    render(<ChatHero />);
    await attach(user);
    await screen.findByText("jd.pdf");
    await user.click(screen.getByRole("button", { name: "Send question" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Send question" })).toBeEnabled());
    expect(screen.getByText("jd.pdf")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Ask a question"), "and the stack?{Enter}");
    expect(stream.mock.calls[1][1].attachment).toEqual({ name: "jd.pdf", text: "Role text" });
    await waitFor(() => expect(screen.getByRole("button", { name: "Send question" })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: "Remove attachment" }));
    await user.type(screen.getByLabelText("Ask a question"), "anything else?{Enter}");
    expect(stream.mock.calls[2][1].attachment).toBeUndefined();
  });

  it("holds one attachment at a time", async () => {
    extract.mockResolvedValueOnce(okResult("a.pdf")).mockResolvedValueOnce(okResult("b.txt"));
    const user = userEvent.setup();
    render(<ChatHero />);
    await attach(user, file("a.pdf"));
    await screen.findByText("a.pdf");
    await attach(user, file("b.txt"));
    await screen.findByText("b.txt");
    expect(screen.queryByText("a.pdf")).toBeNull();
    expect(screen.getAllByRole("button", { name: "Remove attachment" })).toHaveLength(1);
  });

  it("sends only the last 2 history turns when an attachment is attached", async () => {
    stream.mockImplementation(async (_u, _r, onEvent) => {
      onEvent({ type: "text", delta: "answer" });
      return "ok";
    });
    extract.mockResolvedValue(okResult("jd.pdf", "Role text"));
    const user = userEvent.setup();
    render(<ChatHero />);
    for (const q of ["one", "two", "three", "four"]) {
      await user.type(screen.getByLabelText("Ask a question"), `${q}{Enter}`);
      await waitFor(() => expect(screen.getByRole("button", { name: "Send question" })).toBeEnabled());
    }
    expect(stream.mock.calls[3][1].history).toHaveLength(3);
    await attach(user);
    await screen.findByText("jd.pdf");
    await user.type(screen.getByLabelText("Ask a question"), "fit?{Enter}");
    const req = stream.mock.calls[4][1];
    expect(req.history.map((h) => h.question)).toEqual(["three", "four"]);
  });

  it("moves focus to the question input after use, cancel and remove, and announces an attach", async () => {
    const user = userEvent.setup();
    render(<ChatHero />);
    const box = screen.getByLabelText("Ask a question");
    await user.click(screen.getByRole("button", { name: "Paste a job description" }));
    await user.type(screen.getByLabelText("Job description text"), "We need a dev");
    await user.click(screen.getByRole("button", { name: "Use this text" }));
    expect(box).toHaveFocus();
    expect(screen.getByRole("status")).toHaveTextContent("Attached Pasted job description");
    await user.click(screen.getByRole("button", { name: "Paste a job description" }));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(box).toHaveFocus();
    await user.click(screen.getByRole("button", { name: "Remove attachment" }));
    expect(box).toHaveFocus();
    expect(screen.getByRole("status")).not.toHaveTextContent("Attached");
  });

  it("announces a file attach", async () => {
    extract.mockResolvedValue(okResult("jd.pdf"));
    const user = userEvent.setup();
    render(<ChatHero />);
    await attach(user);
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Attached jd.pdf"));
  });
});
