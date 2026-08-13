import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { RevealOnScroll } from "./RevealOnScroll";

describe("RevealOnScroll", () => {
  it("renders its children", () => {
    render(
      <RevealOnScroll>
        <p>Revealed content</p>
      </RevealOnScroll>
    );
    expect(screen.getByText("Revealed content")).toBeInTheDocument();
  });
});
