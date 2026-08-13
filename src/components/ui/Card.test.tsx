import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Card } from "./Card";

describe("Card", () => {
  it("renders its children inside a bordered panel", () => {
    render(
      <Card>
        <p>Card content</p>
      </Card>
    );
    expect(screen.getByText("Card content")).toBeInTheDocument();
  });

  it("merges a custom className with the base styles", () => {
    render(
      <Card className="border-accent/40">
        <p>Featured</p>
      </Card>
    );
    expect(screen.getByText("Featured").parentElement?.className).toMatch(/border-accent\/40/);
  });
});
