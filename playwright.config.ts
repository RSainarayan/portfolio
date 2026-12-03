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
    { name: "desktop", use: { viewport: { width: 1280, height: 800 } } },
    { name: "mobile-360", use: { viewport: { width: 360, height: 740 } } },
  ],
  webServer: {
    command:
      "PAGES_BASE_PATH=/portfolio NEXT_PUBLIC_CHAT_URL=http://localhost:4173/chat-mock npm run build && rm -rf .e2e && mkdir -p .e2e/portfolio && cp -r out/. .e2e/portfolio && npx serve .e2e -l 4173",
    url: "http://localhost:4173/portfolio/",
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
  },
});
