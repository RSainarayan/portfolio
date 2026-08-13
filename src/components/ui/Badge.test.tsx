import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Badge } from "./Badge";

describe("Badge", () => {
  it("renders its children", () => {
    render(<Badge>React</Badge>);
    expect(screen.getByText("React")).toBeInTheDocument();
  });

  it("applies accent styling when variant is accent", () => {
    render(<Badge variant="accent">Featured</Badge>);
    expect(screen.getByText("Featured").className).toMatch(/text-accent/);
  });
});
