import { describe, expect, it } from "vitest";
import { skills } from "./skills";

describe("skills data", () => {
  it("includes the four expected skill categories", () => {
    const categories = skills.map((group) => group.category);
    expect(categories).toEqual([
      "Languages & Frameworks",
      "Cloud & DevOps",
      "Security",
      "Databases",
    ]);
  });

  it("gives every category at least one skill", () => {
    skills.forEach((group) => {
      expect(group.items.length).toBeGreaterThan(0);
    });
  });
});
