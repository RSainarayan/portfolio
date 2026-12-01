import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const SECTIONS = ["about", "ai-work", "experience", "projects", "skills", "education", "built-with", "contact"];

test("loads with no failed requests or 4xx responses", async ({ page }) => {
  const bad: string[] = [];
  page.on("requestfailed", (r) => bad.push(`failed: ${r.url()}`));
  page.on("response", (r) => {
    if (r.status() >= 400) bad.push(`${r.status()}: ${r.url()}`);
  });
  await page.goto("./", { waitUntil: "networkidle" });
  expect(bad).toEqual([]);
});

test("h1 is visible", async ({ page }) => {
  await page.goto("./");
  await expect(page.locator("h1")).toHaveCount(1);
  await expect(page.locator("h1")).toBeVisible();
});

test("no horizontal scroll at 360px", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile-360", "mobile only");
  await page.goto("./");
  const { sw, cw } = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    cw: document.documentElement.clientWidth,
  }));
  expect(sw).toBeLessThanOrEqual(cw);
});

test("first Tab focuses the skip link", async ({ page }) => {
  await page.goto("./");
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to content" });
  await expect(skip).toBeFocused();
  await expect(skip).toHaveAttribute("href", "#main");
});

test("section anchors exist and nav links point to them", async ({ page }) => {
  await page.goto("./");
  for (const id of SECTIONS) {
    await expect(page.locator(`#${id}`)).toHaveCount(1);
  }
  const hrefs = await page.locator("nav a[href^='#']").evaluateAll((els) =>
    els.map((e) => e.getAttribute("href") as string),
  );
  expect(hrefs.length).toBeGreaterThan(0);
  for (const href of hrefs) {
    const id = href.slice(1);
    if (!id) continue;
    expect(await page.locator(`[id="${id}"]`).count(), `target for ${href}`).toBeGreaterThan(0);
  }
});

test("email link is mailto", async ({ page }) => {
  await page.goto("./");
  const link = page.locator("a[href='mailto:shivank2002@gmail.com']").first();
  await expect(link).toHaveAttribute("href", "mailto:shivank2002@gmail.com");
});

for (const scheme of ["dark", "light"] as const) {
  test.describe(`${scheme} theme`, () => {
    test.use({ colorScheme: scheme });
    test("axe wcag2a/wcag2aa has no violations", async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" }); // animations are disabled under reduced motion
      await page.goto("./", { waitUntil: "networkidle" });
      const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
      expect(
        results.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) })),
      ).toEqual([]);
    });
  });
}
