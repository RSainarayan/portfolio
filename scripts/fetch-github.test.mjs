import { describe, expect, it } from "vitest";
import { fetchGithubData } from "./fetch-github.mjs";
import { parseGithubData } from "../src/lib/corpus";

const res = (status, body) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});

function commitsPage(n, start = 0) {
  return Array.from({ length: n }, (_, i) => ({
    sha: "deadbeef" + (start + i),
    commit: {
      message: "secret message",
      author: {
        name: "N",
        email: "me@example.com",
        date: `2024-0${1 + ((start + i) % 9)}-15T10:00:00Z`,
      },
    },
  }));
}

function makeFetch(repoDefs, calls = []) {
  return async (url, init) => {
    calls.push({ url: String(url), init });
    const u = new URL(String(url));
    const m = u.pathname.match(/^\/repos\/([^/]+)\/([^/]+)(\/.*)?$/);
    const def = m && repoDefs[m[2]];
    if (!def) return res(404, { message: "Not Found" });
    const sub = m[3] ?? "";
    if (sub === "") return res(200, def.repo);
    if (sub === "/languages") return res(200, def.languages ?? {});
    if (sub === "/commits") {
      const page = Number(u.searchParams.get("page") ?? "1");
      return res(200, (def.commitPages ?? [])[page - 1] ?? []);
    }
    return res(404, {});
  };
}

const base = (extra = {}) => ({
  name: "x",
  description: "A repo",
  html_url: "https://github.com/o/x",
  private: false,
  fork: false,
  archived: false,
  topics: ["web"],
  readme: "README SECRET TEXT",
  ...extra,
});

describe("fetchGithubData", () => {
  it("keeps only allowed fields", async () => {
    const f = makeFetch({
      x: {
        repo: base(),
        languages: { TypeScript: 100, CSS: 10 },
        commitPages: [commitsPage(3)],
      },
    });
    const data = await fetchGithubData("o", ["x"], f);
    const s = JSON.stringify(data);
    for (const bad of ['"message"', '"email"', '"sha"', "README SECRET", "secret message", "deadbeef", "example.com"]) {
      expect(s).not.toContain(bad);
    }
    expect(data.repos).toEqual([
      {
        name: "x",
        description: "A repo",
        languages: ["TypeScript", "CSS"],
        topics: ["web"],
        url: "https://github.com/o/x",
      },
    ]);
    expect(() => parseGithubData(data)).not.toThrow();
  });

  it("counts commits across pages", async () => {
    const f = makeFetch({
      x: {
        repo: base(),
        languages: { Go: 5, Rust: 9, Python: 7, C: 1 },
        commitPages: [commitsPage(100), commitsPage(37, 100)],
      },
    });
    const data = await fetchGithubData("o", ["x"], f);
    expect(data.commits.perRepo.x).toBe(137);
    expect(data.commits.total).toBe(137);
    expect(data.commits.firstDate).toBe("2024-01-15");
    expect(data.commits.lastDate).toBe("2024-09-15");
    expect(data.commits.topLanguages).toEqual(["Rust", "Python", "Go"]);
    expect(() => parseGithubData(data)).not.toThrow();
  });

  it("skips repos not in allowlist and private/forked/archived repos", async () => {
    const calls = [];
    const g = makeFetch(
      {
        ok: { repo: base({ name: "ok" }), commitPages: [commitsPage(1)] },
        priv: { repo: base({ name: "priv", private: true }) },
        fork: { repo: base({ name: "fork", fork: true }) },
        arch: { repo: base({ name: "arch", archived: true }) },
        other: { repo: base({ name: "other" }) },
      },
      calls,
    );
    const data = await fetchGithubData("o", ["ok", "priv", "fork", "arch"], g);
    expect(data.repos.map((r) => r.name)).toEqual(["ok"]);
    expect(Object.keys(data.commits.perRepo)).toEqual(["ok"]);
    expect(calls.some((c) => c.url.includes("/other"))).toBe(false);
  });

  it("empty allowlist writes empty data without network calls", async () => {
    const calls = [];
    const data = await fetchGithubData("o", [], makeFetch({}, calls));
    expect(calls).toHaveLength(0);
    expect(data.repos).toEqual([]);
    expect(data.commits).toBeNull();
    expect(typeof data.generatedAt).toBe("string");
    expect(() => parseGithubData(data)).not.toThrow();
  });

  it("warns and skips a listed repo that 404s; fails loudly on other errors", async () => {
    const data = await fetchGithubData("o", ["missing"], makeFetch({}), undefined, () => {});
    expect(data.repos).toEqual([]);
    const boom = async () => res(500, {});
    await expect(fetchGithubData("o", ["x"], boom)).rejects.toThrow(/500/);
  });

  it("sends Authorization only when a token is given", async () => {
    const calls = [];
    const defs = { x: { repo: base(), commitPages: [commitsPage(1)] } };
    await fetchGithubData("o", ["x"], makeFetch(defs, calls));
    expect(calls.every((c) => !("Authorization" in c.init.headers))).toBe(true);
    const calls2 = [];
    await fetchGithubData("o", ["x"], makeFetch(defs, calls2), "tok");
    expect(calls2.every((c) => c.init.headers.Authorization === "Bearer tok")).toBe(true);
    expect(calls2[0].init.headers.Accept).toBe("application/vnd.github+json");
  });
});
