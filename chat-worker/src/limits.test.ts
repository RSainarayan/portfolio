import { describe, it, expect } from "vitest";
import { memoryLimiter, bindingLimiter, chooseLimiter } from "./limits";

const cfg = { perWindow: 10, windowMs: 600000, perDay: 50, globalPerDay: 300 };

describe("memoryLimiter", () => {
  it("allows 10 per window then denies", async () => {
    let t = 0;
    const l = memoryLimiter(cfg, () => t);
    for (let i = 0; i < 10; i++) expect(await l.allow("1.1.1.1")).toBe(true);
    expect(await l.allow("1.1.1.1")).toBe(false);
    expect(await l.allow("2.2.2.2")).toBe(true);
    t = 600001;
    expect(await l.allow("1.1.1.1")).toBe(true);
  });
  it("caps per IP per day at 50", async () => {
    let t = 0;
    const l = memoryLimiter(cfg, () => t);
    let ok = 0;
    for (let i = 0; i < 80; i++) {
      t = i * 600001; // new window each call, same day until 144 calls
      if (await l.allow("1.1.1.1")) ok++;
    }
    expect(ok).toBe(50);
  });
  it("caps global per day at 300", async () => {
    const t = 0;
    const l = memoryLimiter({ ...cfg, perWindow: 1000, perDay: 1000 }, () => t);
    let ok = 0;
    for (let i = 0; i < 400; i++) if (await l.allow(`ip${i}`)) ok++;
    expect(ok).toBe(300);
  });
});

describe("bindingLimiter / chooseLimiter", () => {
  it("adapts the binding", async () => {
    const l = bindingLimiter({ RATE_LIMITER: { limit: async ({ key }: { key: string }) => ({ success: key === "ok" }) } } as never);
    expect(await l.allow("ok")).toBe(true);
    expect(await l.allow("no")).toBe(false);
  });
  it("defaults to memory", () => {
    expect(chooseLimiter({} as never)).toBeDefined();
  });
});
