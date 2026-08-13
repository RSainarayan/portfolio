import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Projects } from "./Projects";
import { projects } from "@/data/projects";

describe("Projects", () => {
  it("renders every project title, GitHub link, and the Fisher App award", () => {
    render(<Projects />);
    projects.forEach((project) => {
      expect(screen.getByRole("heading", { name: project.title })).toBeInTheDocument();
    });

    expect(screen.getAllByRole("link", { name: "View on GitHub →" }).length).toBeGreaterThan(0);

    const fisherApp = projects.find((project) => project.slug === "fisher-app")!;
    expect(screen.getByText(fisherApp.award!)).toBeInTheDocument();
  });
});
