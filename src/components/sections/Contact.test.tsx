import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Contact } from "./Contact";
import { profile } from "@/data/profile";

describe("Contact", () => {
  it("renders the email, LinkedIn, and GitHub links", () => {
    render(<Contact />);
    expect(screen.getByRole("link", { name: profile.email })).toHaveAttribute(
      "href",
      `mailto:${profile.email}`
    );
    expect(screen.getByRole("link", { name: "LinkedIn" })).toHaveAttribute(
      "href",
      profile.links.linkedin
    );
    expect(screen.getByRole("link", { name: "GitHub" })).toHaveAttribute(
      "href",
      profile.links.github
    );
  });

  it("renders a form with name, email, and message fields", () => {
    render(<Contact />);
    expect(screen.getByLabelText("Name")).toBeInTheDocument();
    expect(screen.getByLabelText("Email")).toBeInTheDocument();
    expect(screen.getByLabelText("Message")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send message" })).toBeInTheDocument();
  });

  it("posts to the Formspree endpoint", () => {
    render(<Contact />);
    const form = screen.getByRole("button", { name: "Send message" }).closest("form");
    expect(form).toHaveAttribute("action", "https://formspree.io/f/REPLACE_WITH_YOUR_FORM_ID");
  });
});
