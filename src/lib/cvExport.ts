// Public CV export: the same passages the live site uses, as JSON for the Python showcase.
// Findings name pattern numbers and passage ids only, never matched text.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildCorpus, type Passage } from "./corpus";
import { profile } from "../data/profile";

export interface CvExport {
  version: 1;
  exported_at: string;
  passages: { id: string; kind: string; sectionId: string; text: string }[];
}

export function buildCvExport(passages: Passage[], now: Date): CvExport {
  return {
    version: 1,
    exported_at: now.toISOString(),
    passages: passages.map(({ id, kind, sectionId, text }) => ({ id, kind, sectionId, text })),
  };
}

// A run of digits with up to two adjacent separators (space . - ( )) between digits, containing >= 9 digits.
const DIGIT_RUN = /\d(?:[ .\-()]{0,2}\d)*/g;
function hasPhoneLikeRun(text: string): boolean {
  for (const m of text.matchAll(DIGIT_RUN)) {
    if (m[0].replace(/\D/g, "").length >= 9) return true;
  }
  return false;
}

export function scanCvExport(exp: CvExport, patterns: RegExp[], email: { user: string; domain: string }): string[] {
  const findings: string[] = [];
  for (const p of exp.passages) {
    patterns.forEach((re, i) => {
      re.lastIndex = 0;
      if (re.test(p.text)) findings.push(`blocklist pattern #${i + 1} matches passage ${p.id}`);
    });
    const lower = p.text.toLowerCase();
    if (lower.includes(email.user.toLowerCase()) || lower.includes(email.domain.toLowerCase())) {
      findings.push(`email part found in passage ${p.id}`);
    }
    if (hasPhoneLikeRun(p.text)) findings.push(`phone-like digit run found in passage ${p.id}`);
  }
  return findings;
}

export interface RunExportOptions {
  patterns: RegExp[];
  ci: boolean;
  outDir: string;
  now: Date;
  /** Override the corpus (tests only). */
  passages?: Passage[];
}
export interface RunExportResult {
  ok: boolean;
  findings: string[];
  path?: string;
}

export function runExport({ patterns, ci, outDir, now, passages }: RunExportOptions): RunExportResult {
  if (ci && patterns.length === 0) {
    return { ok: false, findings: ["privacy blocklist missing in CI; refusing to export without one"] };
  }
  const exp = buildCvExport(passages ?? buildCorpus(), now);
  const findings = scanCvExport(exp, patterns, profile.email);
  if (findings.length) return { ok: false, findings };
  mkdirSync(outDir, { recursive: true });
  const path = join(outDir, "default_cv.json");
  writeFileSync(path, JSON.stringify(exp, null, 2) + "\n");
  return { ok: true, findings: [], path };
}
