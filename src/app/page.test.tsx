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
});
