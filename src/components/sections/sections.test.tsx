import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AiWork } from "./AiWork";
import { Experience } from "./Experience";
import { Projects } from "./Projects";
import { Skills } from "./Skills";
import { Education } from "./Education";
import { BuiltWith } from "./BuiltWith";
import { Footer } from "./Footer";
import { Contact } from "./Contact";
import { About } from "./About";
import { aiWork } from "@/data/aiWork";
import { experience } from "@/data/experience";
import { skills } from "@/data/skills";
import { degrees, certifications, awards } from "@/data/education";
import { profile } from "@/data/profile";
import { loadBlocklist, blockedPatternIndexes } from "../../../scripts/privacy-blocklist.mjs";

// Private blocklist (see scripts/privacy-blocklist.mjs); empty when none is configured,
// in which case src/data/content.test.ts reports the guard as skipped.
const blocklist = loadBlocklist();

describe("AiWork", () => {
  it("renders every item with the Egtrade label and no links", () => {
    render(<AiWork />);
    for (const a of aiWork) {
      expect(screen.getByRole("heading", { level: 3, name: a.title })).toBeInTheDocument();
      expect(screen.getByText(a.summary)).toBeInTheDocument();
    }
    expect(screen.getAllByText("Professional work at Egtrade")).toHaveLength(aiWork.length);
    expect(screen.queryAllByRole("link")).toHaveLength(0);
  });
});

describe("Experience", () => {
  it("shows both stints, period and bullets", () => {
    render(<Experience />);
    expect(screen.getByText("Feb 2024 – Present")).toBeInTheDocument();
    for (const s of experience[0].stints) {
      expect(screen.getByText(s.title)).toBeInTheDocument();
      expect(screen.getByText(s.period)).toBeInTheDocument();
    }
    for (const b of experience[0].bullets) expect(screen.getByText(b)).toBeInTheDocument();
  });
});

describe("Projects", () => {
  it("fisher has highlights and no link; portfolio links to repo", () => {
    render(<Projects />);
    const fisher = screen.getByRole("heading", { name: "Fisher App" }).closest("article")!;
    expect(within(fisher).getByText(/1st Place, Smart India Hackathon 2023/)).toBeInTheDocument();
    expect(within(fisher).getByText(/SW-16663\/2023/)).toBeInTheDocument();
    expect(within(fisher).queryAllByRole("link")).toHaveLength(0);
    const redback = screen.getByRole("heading", { name: "Redback Operations" }).closest("article")!;
    expect(within(redback).queryAllByRole("link")).toHaveLength(0);
    expect(within(redback).queryByText("Garmin smartwatch")).toBeNull();
    const pf = screen.getByRole("heading", { name: "This portfolio" }).closest("article")!;
    const link = within(pf).getByRole("link");
    expect(link).toHaveAttribute("href", "https://github.com/RSainarayan/portfolio");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(link).toHaveAttribute("target", "_blank");
  });
});

describe("Skills", () => {
  it("renders every group and item", () => {
    render(<Skills />);
    for (const g of skills) {
      expect(screen.getByRole("heading", { level: 3, name: g.name })).toBeInTheDocument();
      for (const i of g.items) expect(screen.getAllByText(i).length).toBeGreaterThan(0);
    }
  });
});

describe("Education", () => {
  it("renders credentials with expected and renewal notes", () => {
    render(<Education />);
    for (const c of [...degrees, ...certifications, ...awards]) {
      expect(screen.getByRole("heading", { level: 4, name: c.title })).toBeInTheDocument();
    }
    for (const g of ["Education", "Certifications", "Awards"]) {
      expect(screen.getByRole("heading", { level: 3, name: g })).toBeInTheDocument();
    }
    expect(screen.getByText(/\(expected\)/)).toBeInTheDocument();
    expect(screen.getByText("Renewal in progress")).toBeInTheDocument();
  });
});

describe("BuiltWith", () => {
  it("names the roles and says the site runs no AI", () => {
    const { container } = render(<BuiltWith />);
    const t = container.textContent ?? "";
    for (const r of ["content", "frontend", "QA", "fact-check and security", "deployment"]) expect(t).toContain(r);
    expect(t).toContain("The site itself is static and runs no AI.");
    expect(t).toContain("content (written only from my CV and my own confirmations)");
    expect(container.querySelector("section")).toHaveAttribute("id", "built-with");
  });
});

describe("Contact", () => {
  it("has contact links", () => {
    const { container } = render(<Contact />);
    expect(container.querySelector("#contact")).not.toBeNull();
    expect(screen.getByRole("link", { name: /Email/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /LinkedIn/ })).toHaveAttribute("href", profile.links.linkedin);
    expect(screen.getByRole("link", { name: /GitHub/ })).toHaveAttribute("href", profile.links.github);
    expect(blockedPatternIndexes(container.textContent ?? "", blocklist)).toEqual([]);
  });
});

describe("About", () => {
  it("renders all paragraphs", () => {
    render(<About />);
    for (const p of profile.about) expect(screen.getByText(p)).toBeInTheDocument();
  });
});

describe("Footer", () => {
  it("is copyright only", () => {
    const { container } = render(<Footer />);
    expect(container.textContent).toContain(`© ${new Date().getFullYear()}`);
    expect(container.querySelector("a")).toBeNull();
    expect(blockedPatternIndexes(container.textContent ?? "", blocklist)).toEqual([]);
  });
});
