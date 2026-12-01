import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Nav } from "./Nav";
import { navItems } from "@/lib/site";

describe("Nav", () => {
  it("renders one anchor per nav item", () => {
    render(<Nav />);
    for (const item of navItems) {
      expect(screen.getByRole("link", { name: item.label })).toHaveAttribute("href", `#${item.id}`);
    }
  });
});
