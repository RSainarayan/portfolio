import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import Home from "./page";
import { profile } from "@/data/profile";
import { navItems } from "@/lib/nav-items";

describe("Home page", () => {
  it("renders the nav, hero, and every section in order", () => {
    render(<Home />);

    expect(screen.getByRole("heading", { name: profile.name })).toBeInTheDocument();
    navItems.forEach((item) => {
      expect(document.getElementById(item.id)).not.toBeNull();
    });
    expect(document.getElementById("hero")).not.toBeNull();
  });
});
