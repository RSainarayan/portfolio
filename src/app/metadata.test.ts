import { describe, expect, it } from "vitest";
import { metadata } from "./layout";
import robots from "./robots";
import sitemap from "./sitemap";
import { SITE_URL } from "@/lib/site";

describe("metadata", () => {
  it("has title, description, base URL and og url", () => {
    expect(metadata.title).toBe("Sainarayan Rajasekaran — AI Developer & Full-Stack Software Engineer");
    expect(String(metadata.description)).toContain("contract roles");
    expect(metadata.metadataBase).toEqual(new URL("https://rsainarayan.github.io/"));
    expect(metadata.openGraph?.url).toBe(SITE_URL);
    expect((metadata.twitter as { card?: string }).card).toBe("summary_large_image");
  });
  it("robots allows all and points at sitemap", () => {
    const r = robots();
    expect(r.rules).toEqual({ userAgent: "*", allow: "/" });
    expect(r.sitemap).toBe(`${SITE_URL}/sitemap.xml`);
  });
  it("sitemap has one entry", () => {
    const s = sitemap();
    expect(s).toHaveLength(1);
    expect(s[0].url).toBe(`${SITE_URL}/`);
  });
});
