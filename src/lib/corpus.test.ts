import { describe, it, expect } from "vitest";
import { buildCorpus, buildCorpusFrom, CORE_ID, type GithubData } from "./corpus";
import { profile } from "../data/profile";
import { experience } from "../data/experience";
import { loadBlocklist, blockedPatternIndexes } from "../../scripts/privacy-blocklist.mjs";

const fixture: GithubData = {
  repos: [
    {
      name: "demo-repo",
      description: "A demo repository",
      languages: ["TypeScript", "Python"],
      topics: ["ai", "rag"],
      url: "https://github.com/RSainarayan/demo-repo",
    },
  ],
  commits: { total: 123, windowDays: 90 },
  generatedAt: "2026-12-03T00:00:00Z",
};

describe("corpus", () => {
  it("includes exactly one core passage with name, headline, current role, availability, location", () => {
    const core = buildCorpus().filter((p) => p.kind === "core");
    expect(core).toHaveLength(1);
    expect(core[0].id).toBe(CORE_ID);
    for (const s of [profile.name, profile.headline, "Technical Lead", profile.availability, "Melbourne"]) {
      expect(core[0].text).toContain(s);
    }
  });

  it("ids are unique and stable across calls", () => {
    const a = buildCorpus();
    expect(new Set(a.map((p) => p.id)).size).toBe(a.length);
    expect(buildCorpus()).toEqual(a);
    expect(a.some((p) => p.id === "fact-skills-1")).toBe(true);
    expect(a.some((p) => p.id === "project-fisher-app")).toBe(true);
  });

  it("never contains email parts", () => {
    const all = buildCorpusFrom({ github: fixture }).map((p) => p.text).join("\n").toLowerCase();
    expect(all).not.toContain(profile.email.user.toLowerCase());
    expect(all).not.toContain(profile.email.domain.toLowerCase());
    expect(all).not.toContain("@");
  });

  it("passes the privacy blocklist", (ctx) => {
    const patterns = loadBlocklist();
    if (!patterns.length) {
      console.warn("privacy blocklist is empty locally: blocklist assertion SKIPPED");
      ctx.skip();
    }
    const all = buildCorpusFrom({ github: fixture }).map((p) => p.text).join("\n");
    expect(blockedPatternIndexes(all, patterns)).toEqual([]);
  });

  it("only Egtrade as employer", () => {
    const exp = buildCorpus().filter((p) => p.sectionId === "experience");
    expect(exp.length).toBeGreaterThan(0);
    expect(exp.every((p) => p.text.includes("Egtrade"))).toBe(true);
    expect(experience.map((j) => j.company)).toEqual(["Egtrade"]);
  });

  it("repo passages only use allowed fields", () => {
    const corpus = buildCorpusFrom({ github: fixture });
    const repo = corpus.find((p) => p.id === "repo-demo-repo")!;
    expect(repo.kind).toBe("repo");
    expect(repo.sectionId).toBe("projects");
    expect(repo.text).toBe(
      "demo-repo: A demo repository. Languages: TypeScript, Python. Topics: ai, rag. https://github.com/RSainarayan/demo-repo",
    );
    const commits = corpus.find((p) => p.id === "commits")!;
    expect(commits.text).toContain("123");
  });

  it("omits the commits passage when commits is null", () => {
    expect(buildCorpusFrom({ github: { repos: [], commits: null, generatedAt: null } }).some((p) => p.id === "commits")).toBe(false);
  });
});
