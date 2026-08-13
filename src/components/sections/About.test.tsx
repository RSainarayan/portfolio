import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { About } from "./About";
import { profile } from "@/data/profile";

describe("About", () => {
  it("renders the summary and open-to badge", () => {
    render(<About />);
    expect(screen.getByText(profile.summary)).toBeInTheDocument();
    expect(screen.getByText(profile.openTo)).toBeInTheDocument();
    expect(screen.getByText(profile.location)).toBeInTheDocument();
  });
});
