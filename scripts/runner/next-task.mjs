// Returns the first unticked "- [ ] Task <id>: <title>" line of HANDOFF.md.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export function nextTask(handoffMd) {
  const m = /^- \[ \] Task ([0-9A-Za-z]+): (.+)$/m.exec(String(handoffMd));
  return m ? { id: m[1], title: m[2].trim() } : null;
}

// CLI: node next-task.mjs [path] -> prints "<id>\t<title>", exit 3 if none.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const t = nextTask(readFileSync(process.argv[2] ?? "HANDOFF.md", "utf8"));
  if (!t) process.exit(3);
  console.log(`${t.id}\t${t.title}`);
}
