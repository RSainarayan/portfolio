import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { EducationAchievements } from "./EducationAchievements";
import { education } from "@/data/education";
import { achievements } from "@/data/achievements";

describe("EducationAchievements", () => {
  it("renders every institution and achievement title", () => {
    render(<EducationAchievements />);
    education.forEach((entry) => {
      expect(screen.getByText(entry.institution)).toBeInTheDocument();
    });
    achievements.forEach((entry) => {
      expect(screen.getByText(entry.title)).toBeInTheDocument();
    });
  });
});
