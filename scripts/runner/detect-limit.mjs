// Heuristic usage-limit detection for Claude Code headless runs.
// Claude Code documents no usage-limit exit code, so we match documented messages.
const PATTERNS = [
  "hit your session limit",
  "hit your weekly limit",
  "monthly spend limit",
  "credit balance is too low",
  "request rejected (429)",
  "rate limit",
];

function jsonIsError(stdout) {
  try {
    const parsed = JSON.parse(stdout);
    return Boolean(parsed && parsed.is_error);
  } catch {
    return false;
  }
}

export function isUsageLimit(exitCode, stdout, stderr) {
  const out = String(stdout ?? "");
  const err = String(stderr ?? "");
  if (exitCode === 0 && !jsonIsError(out)) return false;
  const text = `${out}\n${err}`.toLowerCase();
  return PATTERNS.some((p) => text.includes(p));
}

// CLI: node detect-limit.mjs <exitCode> <stdoutFile> <stderrFile>; exit 0 if a usage limit was hit.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [code, outFile, errFile] = process.argv.slice(2);
  const read = (f) => { try { return readFileSync(f, "utf8"); } catch { return ""; } };
  process.exit(isUsageLimit(Number(code), read(outFile), read(errFile)) ? 0 : 1);
}
