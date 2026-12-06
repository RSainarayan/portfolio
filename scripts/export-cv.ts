// Writes exports/default_cv.json from the live corpus. Run: npm run export:cv
// Prints only pattern numbers and passage ids; never the blocklist or matched text.
import { join } from "node:path";
import { runExport } from "../src/lib/cvExport";
import { loadBlocklist } from "./privacy-blocklist.mjs";

const result = runExport({
  patterns: loadBlocklist(),
  ci: process.env.CI === "true",
  outDir: join(process.cwd(), "exports"),
  now: new Date(),
});

if (!result.ok) {
  console.error("CV export refused:");
  for (const f of result.findings) console.error(`  ${f}`);
  process.exit(1);
}
console.log(`CV export written to exports/default_cv.json`);
