import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import Home from "./page";

describe("Home page", () => {
  it("renders sections in order with one h1", () => {
    const { container } = render(<Home />);
    const ids = Array.from(container.querySelectorAll("section[id]")).map((s) => s.id);
    expect(ids).toEqual(["about", "ai-work", "experience", "projects", "skills", "education", "built-with", "contact"]);
    expect(container.querySelectorAll("h1")).toHaveLength(1);
  });

  it("puts contact inside main and keeps the footer copyright-only", () => {
    const { container } = render(<Home />);
    expect(container.querySelector("main#main #contact")).not.toBeNull();
    const footer = container.querySelector("footer")!;
    expect(footer.querySelector("a")).toBeNull();
    expect(footer.textContent).toContain(`© ${new Date().getFullYear()}`);
  });
});
