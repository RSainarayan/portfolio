import { describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { Hero } from "./Hero";
import { profile } from "@/data/profile";

describe("Hero", () => {
  it("renders the name, tagline, and first role", () => {
    render(<Hero />);
    expect(screen.getByRole("heading", { name: profile.name })).toBeInTheDocument();
    expect(screen.getByText(profile.tagline)).toBeInTheDocument();
    expect(screen.getByTestId("rotating-role")).toHaveTextContent(profile.roles[0]);
  });

  it("cycles to the next role after the interval elapses", () => {
    vi.useFakeTimers();
    render(<Hero />);

    act(() => {
      vi.advanceTimersByTime(2800);
    });

    expect(screen.getByTestId("rotating-role")).toHaveTextContent(profile.roles[1]);
    vi.useRealTimers();
  });

  it("links the CTAs to the projects and contact sections", () => {
    render(<Hero />);
    expect(screen.getByRole("link", { name: "View projects" })).toHaveAttribute(
      "href",
      "#projects"
    );
    expect(screen.getByRole("link", { name: "Contact me" })).toHaveAttribute("href", "#contact");
  });

  it("renders the profile avatar", () => {
    render(<Hero />);
    const avatar = screen.getByAltText(profile.name);
    expect(avatar).toBeInTheDocument();
    expect(avatar.getAttribute("src")).toMatch(/avatar/);
  });
});
