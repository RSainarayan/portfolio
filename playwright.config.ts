import { defineConfig } from "@playwright/test";

// Locally, fall back to the preinstalled Chromium; CI installs its own browser.
const launchOptions = process.env.CI
  ? {}
  : { executablePath: process.env.PW_CHROMIUM_PATH ?? "/opt/pw-browsers/chromium" };

export default defineConfig({
  testDir: "./e2e",
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: "http://localhost:4173/portfolio/",
    launchOptions,
  },
  projects: [
    // Production build: NEXT_PUBLIC_CHAT_URL unset, free text stays scripted.
    { name: "desktop", testIgnore: /chat-ai/, use: { viewport: { width: 1280, height: 800 } } },
    { name: "mobile-360", testIgnore: /chat-ai/, use: { viewport: { width: 360, height: 740 } } },
    // AI build: NEXT_PUBLIC_CHAT_URL set, worker mocked with page.route.
    {
      name: "ai-desktop",
      testMatch: /chat-ai/,
      use: { baseURL: "http://localhost:4174/portfolio/", viewport: { width: 1280, height: 800 } },
    },
    {
      name: "ai-mobile-360",
      testMatch: /chat-ai/,
      use: { baseURL: "http://localhost:4174/portfolio/", viewport: { width: 360, height: 740 } },
    },
  ],
  // Two builds in turn (they share .next/out): AI build first, the production build last so
  // that out/ is left as shipped. Both are then served, AI on 4174 and production on 4173.
  webServer: {
    command: [
      "export PAGES_BASE_PATH=/portfolio",
      "rm -rf .e2e .e2e-ai .next",
      "NEXT_PUBLIC_CHAT_URL=http://localhost:4174/chat-mock npm run build",
      "mkdir -p .e2e-ai/portfolio && cp -r out/. .e2e-ai/portfolio",
      "rm -rf .next out",
      "npm run build",
      "mkdir -p .e2e/portfolio && cp -r out/. .e2e/portfolio",
      "(npx serve .e2e-ai -l 4174 &)",
      "npx serve .e2e -l 4173",
    ].join(" && "),
    url: "http://localhost:4173/portfolio/",
    reuseExistingServer: !process.env.CI,
    timeout: 480_000,
  },
});
