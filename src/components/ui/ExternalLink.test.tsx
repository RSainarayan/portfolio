import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ExternalLink } from "./ExternalLink";

describe("ExternalLink", () => {
  it("opens in a new tab with an accessible hint and hidden icon", () => {
    render(
      <ExternalLink href="https://example.com" className="x">
        Example
      </ExternalLink>,
    );
    const link = screen.getByRole("link", { name: /\(opens in a new tab\)$/ });
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(link).toHaveAttribute("href", "https://example.com");
    expect(link).toHaveClass("x");
    expect(link.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });
});
