import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { join } from "node:path";

const root = new URL("../out", import.meta.url).pathname;
const pattern = /0459\s?073\s?324|(?:\+?61)\s?459\s?073\s?324/;
const binaryExt = /\.(png|jpe?g|gif|webp|ico|woff2?|ttf|otf)$/i;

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
      if (pattern.test(readFileSync(p, "utf8"))) hits.push(p);
    }
  }
})(root);

if (hits.length) {
  console.error("check-out: phone number found in:\n" + hits.join("\n"));
  process.exit(1);
}
console.log(`check-out: ${scanned} text files scanned, no phone number found`);
