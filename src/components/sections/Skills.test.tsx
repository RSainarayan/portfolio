import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Skills } from "./Skills";
import { skills } from "@/data/skills";

describe("Skills", () => {
  it("renders every category heading and its skill items", () => {
    render(<Skills />);
    skills.forEach((group) => {
      expect(screen.getByText(group.category)).toBeInTheDocument();
      group.items.forEach((item) => {
        expect(screen.getAllByText(item).length).toBeGreaterThan(0);
      });
    });
  });
});
