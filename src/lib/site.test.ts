import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("site", () => {
  it("exposes SITE_URL", async () => {
    const { SITE_URL } = await import("./site");
    expect(SITE_URL).toBe("https://rsainarayan.github.io/portfolio");
  });

  it("withBase returns the path unchanged when base path is unset", async () => {
    vi.stubEnv("NEXT_PUBLIC_BASE_PATH", "");
    const { withBase } = await import("./site");
    expect(withBase("/og.png")).toBe("/og.png");
  });

  it("withBase prefixes NEXT_PUBLIC_BASE_PATH", async () => {
    vi.stubEnv("NEXT_PUBLIC_BASE_PATH", "/portfolio");
    const { withBase } = await import("./site");
    expect(withBase("/og.png")).toBe("/portfolio/og.png");
  });

  it("navItems lists the sections in order", async () => {
    const { navItems } = await import("./site");
    expect(navItems.map((n) => n.id)).toEqual([
      "about",
      "ai-work",
      "experience",
      "projects",
      "skills",
      "education",
      "contact",
    ]);
  });
});
