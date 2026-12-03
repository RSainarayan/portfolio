import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Fixture data; the committed github.generated.json stays untouched.
vi.mock("@/data/github.generated.json", () => ({
  default: {
    repos: [
      {
        name: "demo-repo",
        description: "A demo repository",
        languages: ["TypeScript", "Go"],
        topics: [],
        url: "https://github.com/someone/demo-repo",
      },
      { name: "odd-repo", description: null, languages: [], topics: [], url: "https://evil.example/x" },
    ],
    commits: null,
    generatedAt: null,
  },
}));

import { ChatHero } from "./ChatHero";
import { repoFor } from "@/lib/chatTools";

describe("repoFor", () => {
  it("finds a repo by full passage id and ignores others", () => {
    expect(repoFor("repo-demo-repo")?.name).toBe("demo-repo");
    expect(repoFor("repo-missing")).toBeNull();
    expect(repoFor("project-x")).toBeNull();
    expect(repoFor(42)).toBeNull();
  });
});

describe("repo card in the answer", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_CHAT_URL", "https://chat.test/ask");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  const run = async (ids: string[]) => {
    const events = [
      { type: "text", delta: "Here." },
      ...ids.map((id) => ({ type: "tool", name: "show_project", input: { id }, ok: true })),
      { type: "done" },
    ];
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(events.map((e) => JSON.stringify(e)).join("\n") + "\n")),
    );
    const user = userEvent.setup();
    render(<ChatHero />);
    await user.type(screen.getByLabelText("Ask a question"), "repos{Enter}");
    return screen.getByRole("log");
  };

  it("renders name, description, languages and a safe link", async () => {
    const log = await run(["repo-demo-repo", "repo-missing"]);
    await within(log).findByText("A demo repository");
    expect(within(log).getByText("demo-repo")).toBeInTheDocument();
    expect(within(log).getByText("TypeScript · Go")).toBeInTheDocument();
    const link = within(log).getByRole("link", { name: /View on GitHub/ });
    expect(link).toHaveAttribute("href", "https://github.com/someone/demo-repo");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(within(log).queryByText("missing")).toBeNull();
  });

  it("omits the link when the url is not on github.com", async () => {
    const log = await run(["repo-odd-repo"]);
    await within(log).findByText("odd-repo");
    await waitFor(() => expect(log).toHaveAttribute("aria-busy", "false"));
    expect(within(log).queryByRole("link", { name: /View on GitHub/ })).toBeNull();
  });
});
