// Private privacy blocklist.
//
// The patterns themselves (the owner's phone number in its various formats and
// the names of items the owner asked to keep off the site) must never be
// committed to this public repository, and hashing is not an option because a
// short number's hash is trivially reversible. Instead they are loaded at run
// time from:
//   1. env PRIVACY_BLOCKLIST (CI: a repository secret), regex sources separated
//      by newlines or "||"; or, when that is unset or empty,
//   2. a git-ignored local file `.privacy-blocklist` at the repo root, one regex
//      source per line (blank lines and lines starting with "#" are ignored).
//      The file is never consulted when CI=true: CI must use the secret, so a
//      missing secret cannot be masked by a stray file.
// Every pattern is compiled case-insensitively.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// Resolve from this file's own path (string-based, so it also works under test
// environments such as jsdom that replace the global URL class).
export const BLOCKLIST_FILE = join(dirname(fileURLToPath(import.meta.url)), "..", ".privacy-blocklist");

/**
 * @param {string} raw
 * @returns {string[]}
 */
function parse(raw) {
  return raw
    .split(/\r?\n|\|\|/)
    .map((s) => s.trim())
    .filter((s) => s && !s.startsWith("#"));
}

/**
 * Load the private blocklist. Returns an empty array when none is configured.
 * @returns {RegExp[]}
 */
export function loadBlocklist() {
  const env = process.env.PRIVACY_BLOCKLIST;
  let sources = env ? parse(env) : [];
  if (!sources.length && process.env.CI !== "true" && existsSync(BLOCKLIST_FILE)) {
    sources = parse(readFileSync(BLOCKLIST_FILE, "utf8"));
  }
  return sources.map((s, i) => {
    try {
      return new RegExp(s, "i");
    } catch {
      // Never surface the source (or the SyntaxError, whose message contains it):
      // it is private and would otherwise leak into public CI logs.
      throw new Error(`Invalid privacy blocklist pattern #${i + 1}`);
    }
  });
}

/**
 * Indexes (into `patterns`) of the patterns that match `text`. Never returns the
 * matched text itself, so failures do not echo private values into logs.
 * @param {string} text
 * @param {RegExp[]} patterns
 * @returns {number[]}
 */
export function blockedPatternIndexes(text, patterns) {
  return patterns.flatMap((re, i) => (re.test(text) ? [i] : []));
}
