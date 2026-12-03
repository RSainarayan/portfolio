import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// The e2e build is made with NEXT_PUBLIC_CHAT_URL=http://localhost:4174/chat-mock (second build and server in playwright.config.ts).
const CHAT = "**/chat-mock";

const ndjson = (events: object[]) => events.map((e) => JSON.stringify(e)).join("\n") + "\n";
const answer = [
  { type: "meta", model: "claude-haiku-5-5" },
  { type: "passages", items: [] },
  { type: "text", delta: "I build AI features and web apps.\n\n- Egtrade work\n- Side projects" },
  { type: "tool", name: "open_section", input: { id: "projects" }, ok: true },
  { type: "trace", cited: ["core"], ms: { first: 400, total: 900 }, tokens: { in: 120, out: 30 } },
  { type: "done" },
];

async function mockWorker(page: Page) {
  await page.route(CHAT, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/x-ndjson",
      headers: { "access-control-allow-origin": "*" },
      body: ndjson(answer),
    }),
  );
}

const ask = (page: Page, q: string) =>
  page
    .getByLabel("Ask a question")
    .fill(q)
    .then(() => page.getByLabel("Ask a question").press("Enter"));

test("streams an answer, scrolls to Projects and opens the trace panel", async ({ page }) => {
  await mockWorker(page);
  await page.goto("./", { waitUntil: "networkidle" });
  await ask(page, "What do you do?");
  const log = page.getByRole("log");
  await expect(log.getByText("I build AI features and web apps.")).toBeVisible();
  await expect(log.getByRole("listitem")).toHaveCount(2);
  await expect(page.getByText(/AI answers \(Claude Haiku, or Gemini as backup\)/)).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(200);
  await expect(page.locator("#projects")).toBeInViewport();

  const toggle = page.getByRole("button", { name: "Facts the model cited" });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.focus();
  await page.keyboard.press("Enter");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByText(/claude-haiku-5-5/)).toBeVisible();
});

test("falls back to the scripted answer when the worker is unreachable", async ({ page }) => {
  await page.route(CHAT, (route) => route.abort());
  await page.goto("./", { waitUntil: "networkidle" });
  await ask(page, "how can I contact you");
  const log = page.getByRole("log");
  await expect(log.getByText("Scripted answer (AI unavailable)")).toBeVisible();
  await expect(log.getByRole("link", { name: /LinkedIn/ })).toBeVisible();
});

for (const scheme of ["dark", "light"] as const) {
  test(`AI answer with trace open has no axe violations (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await mockWorker(page);
    await page.goto("./", { waitUntil: "networkidle" });
    await ask(page, "What do you do?");
    await page.getByRole("button", { name: "Facts the model cited" }).click();
    await expect(page.getByText(/claude-haiku-5-5/)).toBeVisible();
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(results.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) }))).toEqual([]);
  });
}
