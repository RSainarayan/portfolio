import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Experience } from "./Experience";
import { experience } from "@/data/experience";

describe("Experience", () => {
  it("renders every company, role, and first bullet", () => {
    render(<Experience />);
    experience.forEach((entry) => {
      expect(
        screen.getByRole("heading", { name: `${entry.role} · ${entry.company}` })
      ).toBeInTheDocument();
      expect(screen.getByText(entry.bullets[0])).toBeInTheDocument();
    });
  });
});
