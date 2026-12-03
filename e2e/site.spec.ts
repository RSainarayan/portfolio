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
  const hrefs = await page
    .locator("nav a[href^='#']")
    .evaluateAll((els) => els.map((e) => e.getAttribute("href") as string));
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
      expect(results.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) }))).toEqual([]);
    });
  });
}

// ---------- interactions ----------

const isDesktop = (info: { project: { name: string } }) => info.project.name === "desktop";
const theme = (page: import("@playwright/test").Page) =>
  page.evaluate(() => document.documentElement.getAttribute("data-theme"));
const toggle = (page: import("@playwright/test").Page) =>
  page
    .getByRole("button", { name: /^Switch to (light|dark) theme$/ })
    .locator("visible=true")
    .first();
const trigger = (page: import("@playwright/test").Page) =>
  page.getByRole("button", { name: "Open quick menu" }).locator("visible=true");

test.describe("theme toggle", () => {
  test.use({ colorScheme: "dark" });

  test("switches data-theme and survives reload", async ({ page }) => {
    await page.goto("./");
    await expect(toggle(page)).toHaveAttribute("aria-label", "Switch to light theme");
    await toggle(page).click();
    await expect.poll(() => theme(page)).toBe("light");
    await expect(toggle(page)).toHaveAttribute("aria-label", "Switch to dark theme");
    await page.reload();
    expect(await theme(page)).toBe("light");
    await toggle(page).click();
    await expect.poll(() => theme(page)).toBe("dark");
  });

  test("still switches when localStorage throws", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, "localStorage", {
        get() {
          throw new Error("blocked");
        },
      });
    });
    await page.goto("./");
    await toggle(page).click();
    await expect.poll(() => theme(page)).toBe("light");
  });
});

test.describe("theme toggle stays in sync with the quick menu", () => {
  test.use({ colorScheme: "dark" });

  test("quick menu Toggle theme updates the visible button", async ({ page }) => {
    await page.goto("./");
    await expect(toggle(page)).toHaveAttribute("aria-label", "Switch to light theme");
    await trigger(page).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByRole("combobox").fill("Toggle dark / light theme");
    await page.keyboard.press("Enter");
    await expect(dialog).toHaveCount(0);
    await expect.poll(() => theme(page)).toBe("light");
    await expect(toggle(page)).toHaveAttribute("aria-label", "Switch to dark theme");
    await toggle(page).click();
    await expect.poll(() => theme(page)).toBe("dark");
    await expect(toggle(page)).toHaveAttribute("aria-label", "Switch to light theme");
  });
});

test.describe("quick menu", () => {
  test("Ctrl+K opens, navigates to a section, Escape restores focus", async ({ page }) => {
    await page.goto("./");
    await expect(trigger(page)).toHaveCount(1);
    await trigger(page).focus();
    await page.keyboard.press("Control+k");
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAttribute("aria-modal", "true");
    const input = dialog.getByRole("combobox");
    await expect(input).toBeFocused();
    await expect(dialog.getByRole("option").first()).toBeVisible();

    await input.fill("experience");
    await page.keyboard.press("Enter");
    await expect(dialog).toHaveCount(0);
    const heading = page.locator("#experience-heading");
    await expect.poll(async () => (await heading.boundingBox())?.y ?? -1, { timeout: 5000 }).toBeGreaterThanOrEqual(0);
    await expect.poll(async () => (await heading.boundingBox())?.y ?? 9999, { timeout: 5000 }).toBeLessThanOrEqual(200);

    await trigger(page).focus();
    await page.keyboard.press("Control+k");
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(trigger(page)).toBeFocused();
  });
});

test("sidebar name stays visible after scrolling to #contact (desktop)", async ({ page }, info) => {
  test.skip(!isDesktop(info), "desktop only");
  await page.goto("./");
  await page.locator("#contact").scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(page.locator("header p").first()).toBeInViewport();
});

test("scroll-spy marks the section in view with aria-current", async ({ page }) => {
  await page.goto("./");
  await page.evaluate(() => document.getElementById("projects")!.scrollIntoView());
  const link = page.locator("nav[aria-label='Sections'] a[href='#projects']").locator("visible=true");
  await expect(link).toHaveAttribute("aria-current", "true");
  await expect(page.locator("nav[aria-label='Sections'] a[aria-current='true']").locator("visible=true")).toHaveCount(
    1,
  );
});

test("top bar link scroll lands below the sticky bar (mobile)", async ({ page }, info) => {
  test.skip(isDesktop(info), "mobile only");
  await page.goto("./");
  const bar = page.locator("div.sticky").filter({ has: page.locator("nav[aria-label='Sections']") });
  const barH = (await bar.boundingBox())!.height;
  await page.locator("nav[aria-label='Sections'] a[href='#experience']").locator("visible=true").click();
  const heading = page.locator("#experience-heading");
  await expect.poll(async () => (await heading.boundingBox())?.y ?? -1, { timeout: 5000 }).toBeGreaterThanOrEqual(barH);
  const { sw, cw } = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    cw: document.documentElement.clientWidth,
  }));
  expect(sw).toBeLessThanOrEqual(cw);
});

test("focused sidebar nav link outline is not clipped (desktop)", async ({ page }, info) => {
  test.skip(!isDesktop(info), "desktop only");
  await page.goto("./");
  const link = page.locator("header nav[aria-label='Sections'] a").first();
  await link.focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect(link).toBeFocused();
  const r = await link.evaluate((el) => {
    const b = el.getBoundingClientRect();
    let p = el.parentElement;
    while (p && getComputedStyle(p).overflowY === "visible") p = p.parentElement;
    const c = p!.getBoundingClientRect();
    return { l: b.left - 4, r: b.right + 4, cl: c.left, cr: c.left + p!.clientWidth };
  });
  expect(r.l).toBeGreaterThanOrEqual(r.cl);
  expect(r.r).toBeLessThanOrEqual(r.cr);
});

for (const scheme of ["dark", "light"] as const) {
  test.describe(`${scheme} theme with quick menu open`, () => {
    test.use({ colorScheme: scheme });
    test("axe wcag2a/wcag2aa has no violations", async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("./", { waitUntil: "networkidle" });
      await trigger(page).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
      expect(results.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) }))).toEqual([]);
    });
  });
}

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("content and nav anchors render, no quick menu button", async ({ page }) => {
    await page.goto("./");
    await expect(page.locator("h1")).toBeVisible();
    await expect(page.getByRole("button", { name: "Open quick menu" })).toHaveCount(0);
    expect(await page.locator("nav[aria-label='Sections'] a[href^='#']").count()).toBeGreaterThan(0);
  });
});

test.describe("stack strip and sidebar spacing", () => {
  test("stack separators trail items and never lead a wrapped line (mobile)", async ({ page }, info) => {
    test.skip(isDesktop(info), "mobile only");
    // Narrow enough that the six items must wrap onto several visual lines.
    await page.setViewportSize({ width: 280, height: 740 });
    await page.goto("./");
    const items = page.getByRole("list", { name: "Primary stack" }).getByRole("listitem");
    expect(await items.count()).toBe(6);
    const info2 = await items.evaluateAll((els) =>
      els.map((el) => ({
        top: Math.round(el.getBoundingClientRect().top),
        before: getComputedStyle(el, "::before").content,
        after: getComputedStyle(el, "::after").content,
      })),
    );
    expect(new Set(info2.map((i) => i.top)).size).toBeGreaterThanOrEqual(2);
    // No item may carry a leading separator; every item but the last carries a trailing one.
    for (const [i, it] of info2.entries()) {
      expect(["none", "normal"]).toContain(it.before);
      if (i < info2.length - 1) expect(it.after).toContain("·");
      else expect(["none", "normal"]).toContain(it.after);
    }
  });

  test("stack aligns with pitch; buttons have clear spacing (desktop)", async ({ page }, info) => {
    test.skip(!isDesktop(info), "desktop only");
    await page.goto("./");
    const first = await page.getByRole("list", { name: "Primary stack" }).getByRole("listitem").first().boundingBox();
    const pitch = await page.locator("header p").nth(2).boundingBox();
    expect(Math.abs(first!.x - pitch!.x)).toBeLessThanOrEqual(1);
    const k = await page.locator("header").getByRole("button", { name: "Open quick menu" }).boundingBox();
    const email = await page.locator("header").getByRole("link", { name: "Email" }).boundingBox();
    expect(email!.y - (k!.y + k!.height)).toBeGreaterThanOrEqual(16);
  });
});

test.describe("chat hero", () => {
  const ask = (page: import("@playwright/test").Page) => page.getByLabel("Ask a question");

  for (const vp of [
    { w: 1440, h: 900 },
    { w: 360, h: 740 },
  ]) {
    test(`first screen shows name, headline, photo and ask box at ${vp.w}x${vp.h}`, async ({ page }) => {
      await page.setViewportSize({ width: vp.w, height: vp.h });
      await page.goto("./", { waitUntil: "networkidle" });
      const hero = page.locator(".chat-hero");
      await expect(hero.getByText("Sainarayan Rajasekaran", { exact: true })).toBeInViewport();
      await expect(hero.locator("h1")).toBeInViewport({ ratio: 1 });
      await expect(page.locator("h1")).toHaveCount(1);
      await expect(hero.getByRole("img", { name: "Photo of Sainarayan Rajasekaran" })).toBeInViewport({ ratio: 1 });
      await expect(ask(page)).toBeInViewport({ ratio: 1 });
      await expect(hero.getByRole("button", { name: "Contact" })).toBeInViewport({ ratio: 1 });
    });
  }

  test("avatar loads under the base path; watermark is aria-hidden and h1 is not covered", async ({ page }) => {
    const avatar: number[] = [];
    page.on("response", (r) => {
      if (r.url().includes("/portfolio/avatar/")) avatar.push(r.status());
    });
    await page.goto("./", { waitUntil: "networkidle" });
    const img = page.getByRole("img", { name: "Photo of Sainarayan Rajasekaran" });
    expect(await img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
    expect(avatar.length).toBeGreaterThan(0);
    expect(avatar.every((s) => s === 200)).toBe(true);
    await expect(page.locator(".chat-hero__watermark")).toHaveAttribute("aria-hidden", "true");
    const topEl = await page.locator(".chat-hero h1").evaluate((el) => {
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return !!hit && (hit === el || el.contains(hit));
    });
    expect(topEl).toBe(true);
  });

  test("asking how to contact shows Email, LinkedIn and GitHub in the log; no horizontal scroll", async ({ page }) => {
    await page.goto("./", { waitUntil: "networkidle" });
    await ask(page).fill("how can I contact you");
    await page.getByRole("button", { name: "Send question" }).click();
    const log = page.getByRole("log");
    await expect(log.getByText("how can I contact you")).toBeVisible();
    await expect(log.getByRole("link", { name: "Email" })).toBeVisible();
    await expect(log.getByRole("link", { name: /LinkedIn/ })).toBeVisible();
    await expect(log.getByRole("link", { name: /GitHub/ })).toBeVisible();
    await expect(ask(page)).toBeFocused();
    const { sw, cw } = await page.evaluate(() => ({
      sw: document.documentElement.scrollWidth,
      cw: document.documentElement.clientWidth,
    }));
    expect(sw).toBeLessThanOrEqual(cw);
  });

  test("production build: free text stays scripted, no chat request, scripted note", async ({ page }) => {
    const chatCalls: string[] = [];
    page.on("request", (r) => {
      if (/chat-mock/.test(r.url())) chatCalls.push(r.url());
    });
    await page.goto("./", { waitUntil: "networkidle" });
    await ask(page).fill("how can I contact you");
    await ask(page).press("Enter");
    const log = page.getByRole("log");
    await expect(log.getByRole("link", { name: /LinkedIn/ })).toBeVisible();
    await expect(page.getByText("Answers come from my CV — no AI yet.")).toBeVisible();
    await expect(page.getByText("Scripted answer (AI unavailable)")).toHaveCount(0);
    expect(chatCalls).toEqual([]);
  });

  test("a topic chip answers and Clear chat empties the log", async ({ page }) => {
    await page.goto("./", { waitUntil: "networkidle" });
    await page.locator(".chat-hero").getByRole("button", { name: "Projects" }).click();
    await expect(page.getByRole("log").getByText("Fisher App")).toBeVisible();
    await page.getByRole("button", { name: "Clear chat" }).click();
    await expect(page.getByRole("log")).toBeEmpty();
  });

  for (const scheme of ["dark", "light"] as const) {
    test.describe(`${scheme} theme with chat open`, () => {
      test.use({ colorScheme: scheme });
      test("axe wcag2a/wcag2aa has no violations", async ({ page }) => {
        await page.emulateMedia({ reducedMotion: "reduce" });
        await page.goto("./", { waitUntil: "networkidle" });
        await page.locator(".chat-hero").getByRole("button", { name: "Contact" }).click();
        await page.locator(".chat-hero").getByRole("button", { name: "Projects" }).click();
        await ask(page).fill("asdf");
        await ask(page).press("Enter");
        await expect(page.getByRole("log").getByText("I can answer about my work")).toBeVisible();
        const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
        expect(results.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) }))).toEqual([]);
      });
    });
  }

  test.describe("without JavaScript", () => {
    test.use({ javaScriptEnabled: false });
    test("h1, photo and chip links are present and jump to sections", async ({ page }) => {
      await page.goto("./");
      await expect(page.locator(".chat-hero h1")).toBeVisible();
      await expect(page.getByRole("img", { name: "Photo of Sainarayan Rajasekaran" })).toBeVisible();
      await expect(page.getByLabel("Ask a question")).toHaveCount(0);
      const chips = page.locator(".chat-hero").getByRole("list", { name: "Topics" }).getByRole("link");
      await expect(chips).toHaveCount(6);
      await chips.filter({ hasText: "Skills" }).click();
      await expect(page).toHaveURL(/#skills$/);
      await expect(page.locator("#skills-heading")).toBeInViewport();
    });
  });
});
