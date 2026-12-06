import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import path from "node:path";

const fixture = (name: string) => path.join(__dirname, "../src/test/fixtures/jd", name);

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

const FIT_FALLBACK =
  "The fit check needs the AI, which is unavailable right now. You can browse the skills and experience sections, or get in touch.";
const fitAnswer = [
  { type: "meta", model: "claude-haiku-5-5" },
  { type: "text", delta: "Strong overlap on the agent work." },
  {
    type: "fit",
    items: [
      { requirement: "LangGraph agents", status: "matched", evidence: ["fact-skills-1"] },
      { requirement: "Kubernetes in production", status: "partial", evidence: ["fact-skills-5"] },
      { requirement: "Go services", status: "none", evidence: [] },
    ],
  },
  { type: "trace", cited: ["fact-skills-1", "fact-skills-5"], ms: { first: 400, total: 900 }, tokens: { in: 300, out: 80 } },
  { type: "done" },
];

const attach = (page: Page, name: string) => page.locator('input[type="file"]').setInputFiles(fixture(name));

test("attaching a text PDF shows a chip, loads the pdf.js worker under the base path and renders the fit checklist", async ({ page }) => {
  let body = "";
  await page.route(CHAT, (route) => {
    body = route.request().postData() ?? "";
    return route.fulfill({
      status: 200,
      contentType: "application/x-ndjson",
      headers: { "access-control-allow-origin": "*" },
      body: ndjson(fitAnswer),
    });
  });
  const worker = page.waitForResponse(
    (r) => /\/portfolio\/_next\/static\/media\/[^/]*pdf\.worker[^/]*\.mjs$/.test(new URL(r.url()).pathname),
  );
  await page.goto("./", { waitUntil: "networkidle" });
  await attach(page, "text.pdf");
  await expect(page.getByText("text.pdf", { exact: true })).toBeVisible();
  const res = await worker;
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toMatch(/javascript/);

  await page.getByLabel("Ask a question").press("Enter"); // empty question uses the default
  const log = page.getByRole("log");
  await expect(log.getByText("Does Sainarayan fit this role?")).toBeVisible();
  await expect(log.getByText("LangGraph agents")).toBeVisible();
  await expect(log.getByText("no evidence on the site")).toBeVisible();
  await expect(log.getByText("partly matched")).toBeVisible();
  const sent = JSON.parse(body).attachment;
  expect(sent.name).toBe("text.pdf");
  expect(sent.text.trim().length).toBeGreaterThan(0);

  // The file stays attached after clearing the chat.
  await page.getByRole("button", { name: "Clear chat" }).click();
  await expect(page.getByText("text.pdf", { exact: true })).toBeVisible();
});

test("an image-only PDF is refused with the paste hint", async ({ page }) => {
  await mockWorker(page);
  await page.goto("./", { waitUntil: "networkidle" });
  await attach(page, "image-only.pdf");
  await expect(page.getByText("This PDF has no readable text. Paste the job description instead.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Remove attachment" })).toHaveCount(0);
});

test("a failed fit request shows the fit fallback copy", async ({ page }) => {
  await page.route(CHAT, (route) => route.abort());
  await page.goto("./", { waitUntil: "networkidle" });
  await attach(page, "role.txt");
  await expect(page.getByText("role.txt", { exact: true })).toBeVisible();
  await page.getByLabel("Ask a question").press("Enter");
  const log = page.getByRole("log");
  await expect(log.getByText(FIT_FALLBACK)).toBeVisible();
  await expect(log.getByText("Scripted answer (AI unavailable)")).toBeVisible();
  await expect(log.getByRole("link", { name: /LinkedIn/ })).toBeVisible();
  await expect(log.getByRole("heading")).toHaveCount(0);
  await expect(log.getByText(/Experience —|Skills —/)).toHaveCount(0);
});

for (const scheme of ["dark", "light"] as const) {
  test(`composer with a chip and the fit checklist have no axe violations (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.route(CHAT, (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/x-ndjson",
        headers: { "access-control-allow-origin": "*" },
        body: ndjson(fitAnswer),
      }),
    );
    await page.goto("./", { waitUntil: "networkidle" });
    await attach(page, "role.txt");
    await expect(page.getByText("role.txt", { exact: true })).toBeVisible();
    const chip = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(chip.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) }))).toEqual([]);
    await page.getByLabel("Ask a question").press("Enter");
    await expect(page.getByRole("log").getByText("LangGraph agents")).toBeVisible();
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(results.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) }))).toEqual([]);
  });
}
