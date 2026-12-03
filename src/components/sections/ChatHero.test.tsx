import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ChatHero } from "./ChatHero";
import { profile } from "@/data/profile";
import { projects } from "@/data/projects";
import { topics } from "@/lib/chat";

describe("ChatHero", () => {
  it("has exactly one h1 equal to the headline, and shows the greeting and full name", () => {
    render(<ChatHero />);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1, name: profile.headline })).toBeInTheDocument();
    expect(screen.getByText("Hey, I'm Sainarayan")).toBeInTheDocument();
    expect(screen.getByText(profile.name)).toBeVisible();
  });

  it("renders the avatar with alt text and both widths in srcset", () => {
    render(<ChatHero />);
    const img = screen.getByRole("img", { name: "Photo of Sainarayan Rajasekaran" });
    expect(img).toHaveAttribute("src", expect.stringMatching(/\/avatar\/avatar-962\.webp$/));
    const srcset = img.getAttribute("srcset") ?? "";
    expect(srcset).toMatch(/\/avatar\/avatar-640\.webp 672w/);
    expect(srcset).toMatch(/\/avatar\/avatar-962\.webp 1010w/);
    expect(img).toHaveAttribute("width", "1010");
    expect(img).toHaveAttribute("height", "962");
    expect(img).toHaveAttribute("loading", "eager");
    expect(img.getAttribute("fetchpriority")).toBe("high");
  });

  it("hides the watermark and glow from assistive tech", () => {
    const { container } = render(<ChatHero />);
    const mark = container.querySelector(".chat-hero__watermark");
    expect(mark).toHaveAttribute("aria-hidden", "true");
    expect(mark?.textContent).toBe("Sainarayan");
    expect(container.querySelector(".chat-hero__glow")).toHaveAttribute("aria-hidden", "true");
  });

  it("renders the input, send button and six topic chips", () => {
    render(<ChatHero />);
    expect(screen.getByLabelText("Ask a question")).toHaveAttribute("placeholder", "Ask me anything…");
    expect(screen.getByRole("button", { name: "Send question" })).toBeInTheDocument();
    for (const t of topics) expect(screen.getByRole("button", { name: t.label })).toBeInTheDocument();
  });

  it("clicking Projects appends the question and the project titles", async () => {
    const user = userEvent.setup();
    render(<ChatHero />);
    await user.click(screen.getByRole("button", { name: "Projects" }));
    const log = screen.getByRole("log");
    expect(within(log).getByText("What projects have you built?")).toBeInTheDocument();
    for (const p of projects) expect(within(log).getByText(p.title)).toBeInTheDocument();
    expect(within(log).getByRole("link", { name: /See full section/ })).toHaveAttribute("href", "#projects");
    expect(screen.getByText("Answers come from my CV — no AI yet.")).toBeInTheDocument();
  });

  it("routes typed text and keeps focus in the input", async () => {
    const user = userEvent.setup();
    render(<ChatHero />);
    const input = screen.getByLabelText("Ask a question");
    await user.type(input, "how can I contact you{Enter}");
    const log = screen.getByRole("log");
    expect(within(log).getByRole("link", { name: /LinkedIn/ })).toBeInTheDocument();
    expect(within(log).getByRole("link", { name: /GitHub/ })).toBeInTheDocument();
    expect(within(log).getByText(profile.availability)).toBeInTheDocument();
    expect(input).toHaveFocus();
    expect(input).toHaveValue("");
  });

  it("answers unmatched text with the fallback line", async () => {
    const user = userEvent.setup();
    render(<ChatHero />);
    await user.type(screen.getByLabelText("Ask a question"), "asdf qwerty{Enter}");
    expect(
      within(screen.getByRole("log")).getByText("I can answer about my work, projects, skills and how to contact me."),
    ).toBeInTheDocument();
  });

  it("keeps only the last 6 exchanges", async () => {
    const user = userEvent.setup();
    render(<ChatHero />);
    for (const t of topics) await user.click(screen.getByRole("button", { name: t.label }));
    await user.type(screen.getByLabelText("Ask a question"), "zzz{Enter}");
    const log = screen.getByRole("log");
    expect(within(log).queryByText(topics[0].question)).toBeNull();
    expect(within(log).getByText(topics[1].question)).toBeInTheDocument();
    expect(within(log).getByText("zzz")).toBeInTheDocument();
  });

  it("Clear chat empties the log", async () => {
    const user = userEvent.setup();
    render(<ChatHero />);
    await user.click(screen.getByRole("button", { name: "Skills" }));
    expect(screen.getByRole("log")).not.toBeEmptyDOMElement();
    await user.click(screen.getByRole("button", { name: "Clear chat" }));
    expect(screen.getByRole("log")).toBeEmptyDOMElement();
    expect(screen.queryByRole("button", { name: "Clear chat" })).toBeNull();
  });

  it("server HTML has chip links to sections and no input", () => {
    const html = renderToString(<ChatHero />);
    for (const t of topics) expect(html).toContain(`href="#${t.sectionId}"`);
    expect(html).not.toContain("<input");
    expect(html).not.toContain("<button");
  });
});
