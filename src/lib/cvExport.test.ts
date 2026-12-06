// Tests for the public CV export. Failures and logs name pattern numbers and passage ids only.
import { describe, it, expect, afterEach } from "vitest";
import { mkdtempSync, readFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildCorpus, buildCorpusFrom, type GithubData } from "./corpus";
import { profile } from "../data/profile";
import { buildCvExport, scanCvExport, runExport } from "./cvExport";

const now = new Date("2026-12-06T10:00:00Z");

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

const dirs: string[] = [];
const tmp = () => {
  const d = mkdtempSync(join(tmpdir(), "cvexp-"));
  dirs.push(d);
  return d;
};
afterEach(() => {
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
});

describe("buildCvExport", () => {
  const exp = buildCvExport(buildCorpus(), now);

  it("has the documented shape", () => {
    expect(exp.version).toBe(1);
    expect(exp.exported_at).toBe("2026-12-06T10:00:00.000Z");
    expect(Object.keys(exp).sort()).toEqual(["exported_at", "passages", "version"]);
    expect(exp.passages.length).toBeGreaterThan(0);
    for (const p of exp.passages) {
      expect(Object.keys(p).sort()).toEqual(["id", "kind", "sectionId", "text"]);
      expect(Object.values(p).every((v) => typeof v === "string" && v.length > 0)).toBe(true);
    }
  });

  it("contains every buildCorpus() id", () => {
    const ids = new Set(exp.passages.map((p) => p.id));
    for (const p of buildCorpus()) expect(ids.has(p.id)).toBe(true);
    expect(ids.size).toBe(exp.passages.length);
  });

  it("has no email part and no phone-like digit run in the real output", () => {
    expect(scanCvExport(exp, [], profile.email)).toEqual([]);
    expect(JSON.stringify(exp)).not.toContain(profile.email.user);
  });
});

describe("scanCvExport", () => {
  it("reports pattern number and passage id only", () => {
    const exp = buildCvExport(buildCorpusFrom({ github: planted }), now);
    const f = scanCvExport(exp, [/PLANTED-SECRET-\d+/i], profile.email);
    expect(f).toEqual(["blocklist pattern #1 matches passage repo-demo-repo"]);
    expect(f.join()).not.toContain("PLANTED-SECRET");
  });

  it("flags an email part and a phone-like digit run without echoing them", () => {
    const base = buildCvExport(buildCorpusFrom({ github: planted }), now);
    const mk = (text: string) => ({ ...base, passages: [{ ...base.passages[0], text }] });
    const id = base.passages[0].id;
    expect(scanCvExport(mk(`mail ${profile.email.user}`), [], profile.email)).toEqual([`email part found in passage ${id}`]);
    expect(scanCvExport(mk("In 2024-2026 I shipped 12 things"), [], profile.email)).toEqual([]);
  });

  const mkText = (text: string) => {
    const base = buildCvExport(buildCorpusFrom({ github: planted }), now);
    return { exp: { ...base, passages: [{ ...base.passages[0], text }] }, id: base.passages[0].id };
  };
  it.each(["(555) 123-4567", "+1 (555) 123.4567", "555 123-4567", "07911 123456"])("flags phone-like %s on its own", (num) => {
    const { exp, id } = mkText(`call ${num} now`);
    expect(scanCvExport(exp, [], profile.email)).toEqual([`phone-like digit run found in passage ${id}`]);
  });
  it.each(["2025-01-10 to 2026-11-30", "v1.2.3"])("does not flag %s", (txt) => {
    expect(scanCvExport(mkText(txt).exp, [], profile.email)).toEqual([]);
  });
});

describe("runExport", () => {
  it("writes exports/default_cv.json when clean", () => {
    const outDir = tmp();
    const r = runExport({ patterns: [/NOPE-NEVER/i], ci: false, outDir, now });
    expect(r.ok).toBe(true);
    expect(r.findings).toEqual([]);
    expect(r.path).toBe(join(outDir, "default_cv.json"));
    const parsed = JSON.parse(readFileSync(r.path!, "utf8"));
    expect(parsed.version).toBe(1);
    expect(parsed.passages.length).toBe(buildCorpus().length);
  });

  it("fails with no file and no matched text on a planted blocklist pattern", () => {
    const outDir = tmp();
    const r = runExport({ patterns: [/PLANTED-SECRET-\d+/i], ci: false, outDir, now, passages: buildCorpusFrom({ github: planted }) });
    expect(r.ok).toBe(false);
    expect(r.findings).toEqual(["blocklist pattern #1 matches passage repo-demo-repo"]);
    expect(r.path).toBeUndefined();
    expect(existsSync(join(outDir, "default_cv.json"))).toBe(false);
  });

  it("fails closed when CI is true and no blocklist is configured", () => {
    const outDir = tmp();
    const r = runExport({ patterns: [], ci: true, outDir, now });
    expect(r.ok).toBe(false);
    expect(r.findings.join()).toMatch(/blocklist/i);
    expect(existsSync(join(outDir, "default_cv.json"))).toBe(false);
  });

  it("allows an empty blocklist locally", () => {
    const r = runExport({ patterns: [], ci: false, outDir: tmp(), now });
    expect(r.ok).toBe(true);
  });
});
