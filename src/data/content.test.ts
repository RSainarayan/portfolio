import { describe, it, expect } from "vitest";
import { profile } from "./profile";
import { experience } from "./experience";
import { aiWork } from "./aiWork";
import { projects } from "./projects";
import { skills } from "./skills";
import { degrees, certifications, awards } from "./education";

const all = { profile, experience, aiWork, projects, skills, degrees, certifications, awards };

describe("content privacy guards", () => {
  const json = JSON.stringify(all);
  it.each([/0459\s?073\s?324/, /0459073324/, /(?:\+?61)\s?459\s?073\s?324/, /Digital Power Links/i, /Accenture/i, /internship/i])(
    "does not contain %s",
    (re) => {
      expect(json).not.toMatch(re);
    },
  );
});

describe("content facts", () => {
  it("pitch is verbatim", () => {
    expect(profile.pitch).toBe(
      "Technical lead at Egtrade since February 2024. I build multi-agent AI workflows with LangGraph, RAG and MCP that run in production — and the Java, TypeScript and Python services behind them.",
    );
  });
  it("availability", () => {
    expect(profile.availability).toBe("Open to contract roles");
    expect(profile.primaryStack).toEqual(["LangGraph", "RAG", "MCP", "Java", "TypeScript", "Python"]);
  });
  it("experience[0] is Egtrade from Feb 2024 with 7 bullets", () => {
    expect(experience[0].company).toBe("Egtrade");
    expect(experience[0].period.startsWith("Feb 2024")).toBe(true);
    expect(experience[0].bullets).toHaveLength(7);
  });
  it("fisher-app has copyright highlight and no href", () => {
    const fisher = projects.find((p) => p.slug === "fisher-app");
    expect(fisher?.highlights?.some((h) => h.includes("SW-16663/2023"))).toBe(true);
    expect(fisher?.href).toBeUndefined();
  });
  it("skill groups in order", () => {
    expect(skills.map((s) => s.name)).toEqual([
      "Agentic AI",
      "AI dev tools",
      "Back end",
      "Front end",
      "Cloud and DevOps",
      "Databases",
      "Testing and security",
    ]);
  });
  it("CEH renewal in progress", () => {
    expect(certifications[0].detail).toBe("Renewal in progress");
  });
  it("master's is expected", () => {
    expect(degrees[0].period).toContain("(expected)");
  });
  it("has three AI items", () => {
    expect(aiWork).toHaveLength(3);
  });
});
