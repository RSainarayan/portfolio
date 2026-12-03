// Fetches public GitHub project cards and commit totals into
// src/data/github.generated.json. Plain ESM, no dependencies.
// Only name, description, languages, topics, url and commit counts/dates are
// kept: no README text, code, issues, commit messages, hashes or emails.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const OWNER = "RSainarayan";
const API = "https://api.github.com";
const PER_PAGE = 100;
const MAX_PAGES = 100;

/**
 * @typedef {{name: string, description: string|null, languages: string[], topics: string[], url: string}} GithubRepo
 * @typedef {{total: number, perRepo: Record<string, number>, firstDate: string, lastDate: string, topLanguages: string[]}} GithubCommits
 * @typedef {{repos: GithubRepo[], commits: GithubCommits|null, generatedAt: string}} GithubData
 */

/**
 * @param {string} owner
 * @param {string[]} repos allowlisted repo names
 * @param {typeof fetch} fetchImpl
 * @param {string} [token] sent as a Bearer token when given; never logged
 * @param {(msg: string) => void} [warn]
 * @returns {Promise<GithubData>}
 */
export async function fetchGithubData(owner, repos, fetchImpl, token, warn = console.warn) {
  const headers = { Accept: "application/vnd.github+json" };
  if (token) headers.Authorization = `Bearer ${token}`;

  /** @returns {Promise<{status: number, body: any}>} */
  const get = async (path, allow = []) => {
    const r = await fetchImpl(`${API}${path}`, { headers });
    if (!r.ok && !allow.includes(r.status)) {
      throw new Error(`GitHub request failed: ${r.status} for ${path.split("?")[0]}`);
    }
    return { status: r.status, body: r.ok ? await r.json() : null };
  };

  const outRepos = [];
  const perRepo = {};
  const langBytes = {};
  let first = null;
  let last = null;
  let total = 0;

  for (const name of repos) {
    const base = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;
    const meta = await get(base, [404]);
    if (meta.status === 404) {
      warn(`warning: ${owner}/${name} not found (404), skipping`);
      continue;
    }
    const r = meta.body;
    if (r.private || r.fork || r.archived) continue;

    const bytes = (await get(`${base}/languages`)).body ?? {};
    const languages = Object.entries(bytes)
      .sort((a, b) => b[1] - a[1])
      .map(([lang]) => lang);
    for (const [lang, n] of Object.entries(bytes)) langBytes[lang] = (langBytes[lang] ?? 0) + n;

    let count = 0;
    for (let page = 1; page <= MAX_PAGES; page++) {
      // 409 = empty repository
      const c = await get(
        `${base}/commits?author=${encodeURIComponent(owner)}&per_page=${PER_PAGE}&page=${page}`,
        [409],
      );
      const items = Array.isArray(c.body) ? c.body : [];
      for (const item of items) {
        const date = item?.commit?.author?.date;
        if (typeof date !== "string") continue;
        const day = date.slice(0, 10);
        if (first === null || day < first) first = day;
        if (last === null || day > last) last = day;
        count++;
      }
      if (items.length < PER_PAGE) break;
      if (page === MAX_PAGES) {
        warn(`warning: ${owner}/${name} commit count truncated at ${MAX_PAGES * PER_PAGE}`);
      }
    }

    outRepos.push({
      name: r.name,
      description: r.description ?? null,
      languages,
      topics: Array.isArray(r.topics) ? r.topics : [],
      url: r.html_url,
    });
    perRepo[r.name] = count;
    total += count;
  }

  const topLanguages = Object.entries(langBytes)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([lang]) => lang);

  return {
    repos: outRepos,
    commits:
      total > 0 && first && last
        ? { total, perRepo, firstDate: first, lastDate: last, topLanguages }
        : null,
    generatedAt: new Date().toISOString(),
  };
}

async function main() {
  const allowUrl = new URL("../src/data/github.allowlist.json", import.meta.url);
  const outUrl = new URL("../src/data/github.generated.json", import.meta.url);
  const list = JSON.parse(readFileSync(allowUrl, "utf8"));
  if (!Array.isArray(list) || !list.every((x) => typeof x === "string")) {
    throw new Error("github.allowlist.json must be an array of repo names");
  }
  const data = await fetchGithubData(OWNER, list, fetch, process.env.GITHUB_TOKEN || undefined);
  writeFileSync(outUrl, JSON.stringify(data, null, 2) + "\n");
  console.log(`Wrote ${data.repos.length} repos to src/data/github.generated.json`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((err) => {
    console.error(`fetch-github failed: ${err.message}`);
    process.exit(1);
  });
}
