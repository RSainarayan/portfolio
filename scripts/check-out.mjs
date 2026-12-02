import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { join } from "node:path";
import { loadBlocklist, blockedPatternIndexes } from "./privacy-blocklist.mjs";

const root = new URL("../out", import.meta.url).pathname;
const binaryExt = /\.(png|jpe?g|gif|webp|ico|woff2?|ttf|otf)$/i;

const patterns = loadBlocklist();
if (!patterns.length) {
  if (process.env.CI === "true") {
    console.error("check-out: PRIVACY_BLOCKLIST secret missing; refusing to pass without a privacy blocklist");
    process.exit(1);
  }
  console.warn(
    "check-out: WARNING no privacy blocklist configured (set PRIVACY_BLOCKLIST or create .privacy-blocklist); privacy scan skipped",
  );
  process.exit(0);
}

if (!existsSync(root)) {
  console.error("check-out: out/ not found; run npm run build first");
  process.exit(1);
}

const hits = [];
let scanned = 0;
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (!binaryExt.test(name)) {
      scanned++;
      const idx = blockedPatternIndexes(readFileSync(p, "utf8"), patterns);
      if (idx.length) hits.push(`${p} (blocklist pattern #${idx.map((i) => i + 1).join(", #")})`);
    }
  }
})(root);

if (hits.length) {
  console.error("check-out: blocked private content found in:\n" + hits.join("\n"));
  process.exit(1);
}
console.log(`check-out: ${scanned} text files scanned against ${patterns.length} blocklist patterns, no matches`);
