import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Section } from "./Section";

describe("Section", () => {
  it("renders the id, title, eyebrow, subtitle, and children", () => {
    render(
      <Section id="about" eyebrow="About" title="Who I am" subtitle="A short intro">
        <p>Body content</p>
      </Section>
    );

    expect(document.getElementById("about")).not.toBeNull();
    expect(screen.getByText("About")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Who I am" })).toBeInTheDocument();
    expect(screen.getByText("A short intro")).toBeInTheDocument();
    expect(screen.getByText("Body content")).toBeInTheDocument();
  });

  it("omits the eyebrow and subtitle when not provided", () => {
    render(
      <Section id="contact" title="Let's talk">
        <p>Body</p>
      </Section>
    );

    expect(screen.getByText("Let's talk")).toBeInTheDocument();
    expect(screen.queryByText("About")).not.toBeInTheDocument();
    expect(screen.queryByText("A short intro")).not.toBeInTheDocument();
  });
});
