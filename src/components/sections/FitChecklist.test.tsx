import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { FitChecklist, evidenceLabel } from "./FitChecklist";
import type { FitItem } from "@/lib/chatProtocol";

const items: FitItem[] = [
  { requirement: "LangGraph agents", status: "matched", evidence: ["fact-skills-1", "fact-ai-work-1"] },
  { requirement: "Kubernetes in production", status: "partial", evidence: ["fact-skills-5"] },
  { requirement: "Go services", status: "none", evidence: [] },
];

describe("FitChecklist", () => {
  it("renders one entry per requirement with its status wording", () => {
    render(<FitChecklist items={items} />);
    const rows = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveTextContent("LangGraph agents");
    expect(rows[0]).toHaveTextContent("matched");
    expect(rows[0]).toHaveTextContent("✓");
    expect(rows[1]).toHaveTextContent("partly matched");
    expect(rows[1]).toHaveTextContent("~");
    expect(rows[2]).toHaveTextContent("no evidence on the site");
    expect(rows[2]).toHaveTextContent("✗");
  });

  it("shows a readable label per cited fact, never its id, and falls back to the id for unknown passages", () => {
    render(<FitChecklist items={[...items, { requirement: "X", status: "partial", evidence: ["no-such-passage"] }]} />);
    expect(screen.getByText("Skills — Agentic AI")).toBeInTheDocument();
    expect(screen.getByText("Skills — Cloud and DevOps")).toBeInTheDocument();
    expect(screen.queryByText(/fact-skills-1/)).toBeNull();
    expect(screen.getByText("no-such-passage")).toBeInTheDocument();
    expect(evidenceLabel("fact-ai-work-1").length).toBeLessThanOrEqual(40);
  });

  it("renders nothing for an empty list", () => {
    const { container } = render(<FitChecklist items={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
