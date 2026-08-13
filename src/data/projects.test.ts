import { describe, expect, it } from "vitest";
import { projects } from "./projects";

describe("projects data", () => {
  it("features Fisher App with its award", () => {
    const fisherApp = projects.find((project) => project.slug === "fisher-app");
    expect(fisherApp).toBeDefined();
    expect(fisherApp?.featured).toBe(true);
    expect(fisherApp?.award).toMatch(/Smart India Hackathon/);
  });

  it("gives every project a GitHub link and at least one tech tag", () => {
    projects.forEach((project) => {
      expect(project.github).toMatch(/^https:\/\/github\.com\//);
      expect(project.tech.length).toBeGreaterThan(0);
    });
  });
});
