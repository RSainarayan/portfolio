import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DepthHero } from "./DepthHero";
import { profile } from "@/data/profile";

describe("DepthHero", () => {
  it("renders the page's h1 with the profile name", () => {
    render(<DepthHero />);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1, name: profile.name })).toBeInTheDocument();
  });

  it("shows headline, pitch and both badges", () => {
    render(<DepthHero />);
    expect(screen.getByText(profile.headline)).toBeInTheDocument();
    expect(screen.getByText(profile.pitch)).toBeInTheDocument();
    expect(screen.getByText(profile.availability)).toBeInTheDocument();
    expect(screen.getByText(profile.location)).toBeInTheDocument();
  });

  it("renders the avatar with alt text and both widths in srcset", () => {
    render(<DepthHero />);
    const img = screen.getByRole("img", { name: "Photo of Sainarayan Rajasekaran" });
    expect(img).toHaveAttribute("src", expect.stringMatching(/\/avatar\/avatar-962\.webp$/));
    const srcset = img.getAttribute("srcset") ?? "";
    expect(srcset).toMatch(/\/avatar\/avatar-640\.webp 672w/);
    expect(srcset).toMatch(/\/avatar\/avatar-962\.webp 1010w/);
    expect(img).toHaveAttribute("width", "1010");
    expect(img).toHaveAttribute("height", "962");
    expect(img).toHaveAttribute("loading", "eager");
    expect(img).toHaveAttribute("decoding", "async");
    expect(img.getAttribute("fetchpriority")).toBe("high");
  });

  it("hides the giant name and glow from assistive tech", () => {
    const { container } = render(<DepthHero />);
    const big = container.querySelector(".depth-hero__bigname");
    expect(big).toHaveAttribute("aria-hidden", "true");
    expect(big?.textContent).toBe(profile.name.replace(" ", ""));
    expect(container.querySelector(".depth-hero__glow")).toHaveAttribute("aria-hidden", "true");
  });
});
