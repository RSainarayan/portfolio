// Privacy gate over the REAL corpus (buildCorpus() reads src/data/github.generated.json, which
// `npm run github:data` rewrites in CI). Run alone with:
//   PRIVACY_BLOCKLIST=... npx vitest run src/lib/corpus.privacy.test.ts
// Failures name pattern numbers and passage ids only, never the matched text.
import { describe, it, expect } from "vitest";
import { buildCorpus, buildCorpusFrom, type GithubData, type Passage } from "./corpus";
import { profile } from "../data/profile";
import { loadBlocklist } from "../../scripts/privacy-blocklist.mjs";

export function scanCorpus(passages: Passage[], patterns: RegExp[], email: { user: string; domain: string }) {
  const findings: string[] = [];
  for (const p of passages) {
    patterns.forEach((re, i) => {
      if (re.test(p.text)) findings.push(`blocklist pattern #${i + 1} matches passage ${p.id}`);
    });
    const lower = p.text.toLowerCase();
    if (lower.includes(email.user.toLowerCase()) || lower.includes(email.domain.toLowerCase())) {
      findings.push(`email part found in passage ${p.id}`);
    }
  }
  return findings;
}

const planted: GithubData = {
  repos: [
    {
      name: "demo-repo",
      description: "Contains PLANTED-SECRET-123 here",
      languages: ["TypeScript"],
      topics: ["ai"],
      url: "https://github.com/RSainarayan/demo-repo",
    },
  ],
  commits: { total: 1, perRepo: { "demo-repo": 1 }, firstDate: "2025-01-10", lastDate: "2026-11-30", topLanguages: ["TypeScript"] },
  generatedAt: "2026-12-03T00:00:00Z",
};

describe("scanCorpus", () => {
  it("fails on a planted blocked string and reports ids, not text", () => {
    const f = scanCorpus(buildCorpusFrom({ github: planted }), [/PLANTED-SECRET-\d+/i], profile.email);
    expect(f).toEqual(["blocklist pattern #1 matches passage repo-demo-repo"]);
    expect(f.join()).not.toContain("PLANTED-SECRET");
  });

  it("fails on an email part in a repo description", () => {
    const bad = { ...planted, repos: [{ ...planted.repos[0], description: `mail ${profile.email.user}` }] };
    expect(scanCorpus(buildCorpusFrom({ github: bad }), [], profile.email)).toEqual([
      "email part found in passage repo-demo-repo",
    ]);
  });

  it("passes clean data", () => {
    expect(scanCorpus(buildCorpusFrom({ github: { ...planted, repos: [] } }), [/PLANTED-SECRET/i], profile.email)).toEqual([]);
  });
});

describe("real corpus privacy gate", () => {
  it("has no blocklist matches and no email parts (fails closed in CI without a blocklist)", (ctx) => {
    const patterns = loadBlocklist();
    if (!patterns.length) {
      if (process.env.CI === "true") {
        throw new Error("PRIVACY_BLOCKLIST secret missing in CI; refusing to pass without a privacy blocklist");
      }
      console.warn("privacy blocklist not configured locally: corpus privacy gate SKIPPED");
      ctx.skip();
    }
    expect(scanCorpus(buildCorpus(), patterns, profile.email)).toEqual([]);
  });
});
