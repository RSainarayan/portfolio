import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Hero } from "./Hero";
import { About } from "./About";
import { profile } from "@/data/profile";

describe("Hero", () => {
  it("renders identity, availability and links", () => {
    const { container } = render(<Hero />);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1, name: "Sainarayan Rajasekaran" })).toBeInTheDocument();
    expect(screen.getByText("AI Developer & Full-Stack Software Engineer")).toBeInTheDocument();
    expect(screen.getByText("Open to contract roles")).toBeInTheDocument();
    expect(screen.getByText("Melbourne, VIC · Open to relocation")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /LinkedIn/ })).toHaveAttribute("href", profile.links.linkedin);
    expect(screen.getByRole("link", { name: /GitHub/ })).toHaveAttribute("href", profile.links.github);
    expect(screen.getByRole("link", { name: /Email/ })).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/0459/);
  });
});

describe("About", () => {
  it("renders all paragraphs", () => {
    render(<About />);
    for (const p of profile.about) expect(screen.getByText(p)).toBeInTheDocument();
  });
});
