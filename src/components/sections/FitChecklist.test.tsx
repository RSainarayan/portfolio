import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { FitChecklist } from "./FitChecklist";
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

  it("shows an evidence label per cited fact, falling back to the id", () => {
    render(<FitChecklist items={items} />);
    expect(screen.getByText("fact-skills-1")).toBeInTheDocument();
    expect(screen.getByText("fact-ai-work-1")).toBeInTheDocument();
    expect(screen.getByText("fact-skills-5")).toBeInTheDocument();
  });

  it("renders nothing for an empty list", () => {
    const { container } = render(<FitChecklist items={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
