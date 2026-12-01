// Regenerates src/app/opengraph-image.png (1200x630). Run: node scripts/render-og.mjs
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src/app/opengraph-image.png");

const html = `<!doctype html><html><head><meta charset="utf-8"><style>
  html,body{margin:0;width:1200px;height:630px;background:#0b0f14;font-family:"Noto Sans",ui-sans-serif,system-ui,"Segoe UI",Roboto,Arial,sans-serif}
  .wrap{box-sizing:border-box;width:1200px;height:630px;padding:0 80px;display:flex;flex-direction:column;justify-content:center}
  h1{margin:0;font-size:72px;font-weight:400;color:#e6edf3;line-height:1.1}
  .h{margin:24px 0 0;font-size:36px;color:#9fb0c0}
  .a{margin:56px 0 0;font-size:30px;color:#22d3ee}
</style></head><body><div class="wrap">
  <h1>Sainarayan Rajasekaran</h1>
  <p class="h">AI Developer &amp; Full-Stack Software Engineer</p>
  <p class="a">Open to contract roles</p>
</div></body></html>`;

// Same fallback as playwright.config.ts: preinstalled Chromium locally, bundled browser in CI.
const browser = await chromium.launch(
  process.env.CI ? {} : { executablePath: process.env.PW_CHROMIUM_PATH ?? "/opt/pw-browsers/chromium" },
);
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  await page.setContent(html);
  await page.screenshot({ path: out, type: "png" });
  console.log(`wrote ${out}`);
} finally {
  await browser.close();
}
