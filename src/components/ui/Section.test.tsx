import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Section } from "./Section";
import { Card } from "./Card";
import { Badge } from "./Badge";

describe("Section", () => {
  it("labels the section by its heading", () => {
    render(<Section id="x" title="Hello">body</Section>);
    const region = screen.getByRole("region", { name: "Hello" });
    expect(region).toHaveAttribute("id", "x");
    expect(screen.getByRole("heading", { level: 2, name: "Hello" })).toBeInTheDocument();
  });
});

describe("Card", () => {
  it("renders h3 and optional footer", () => {
    const { rerender } = render(<Card title="T">c</Card>);
    expect(screen.getByRole("heading", { level: 3, name: "T" })).toBeInTheDocument();
    expect(screen.queryByTestId("footer")).toBeNull();
    rerender(<Card title="T" footer={<span data-testid="footer">f</span>}>c</Card>);
    expect(screen.getByTestId("footer")).toBeInTheDocument();
  });
});

describe("Badge", () => {
  it("renders children", () => {
    render(<Badge>Java</Badge>);
    expect(screen.getByText("Java")).toBeInTheDocument();
  });
});
