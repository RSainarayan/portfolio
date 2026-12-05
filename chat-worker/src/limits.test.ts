import { describe, it, expect } from "vitest";
import { memoryLimiter, chooseLimiter, DEFAULT_LIMITS } from "./limits";
import { checkAndIncrement, hashIp, type CounterStore } from "./limiterCore";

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

it("memory limiter prunes idle IPs", async () => {
  let t = 0;
  const l = memoryLimiter({ ...cfg, perDay: 1000, globalPerDay: 100000 }, () => t);
  for (let i = 0; i < 50; i++) await l.allow(`ip${i}`);
  t = 86400000 * 2;
  await l.allow("x"); // triggers sweep; behaviour check: old IPs start fresh
  expect(await l.allow("ip1")).toBe(true);
});

describe("weighted cost", () => {
  it("memoryLimiter refuses a cost-3 request that would exceed the window, whole", async () => {
    const l = memoryLimiter(cfg, () => 0);
    expect(await l.allow("a", 3)).toBe(true);
    expect(await l.allow("a", 3)).toBe(true);
    expect(await l.allow("a", 3)).toBe(true); // 9
    expect(await l.allow("a", 3)).toBe(false); // would be 12; consumes nothing
    expect(await l.allow("a")).toBe(true); // 10
    expect(await l.allow("a")).toBe(false);
  });
  it("memoryLimiter weighs per-day and global caps", async () => {
    const l = memoryLimiter({ ...cfg, perWindow: 1000, globalPerDay: 7 }, () => 0);
    expect(await l.allow("a", 3)).toBe(true);
    expect(await l.allow("b", 3)).toBe(true);
    expect(await l.allow("c", 3)).toBe(false);
    expect(await l.allow("c")).toBe(true);
  });
  it("doLimiter forwards the cost", async () => {
    const calls: [string, number | undefined][] = [];
    const stub = { allow: async (ip: string, c?: number) => (calls.push([ip, c]), true) };
    const l = chooseLimiter({ LIMITER_DO: { idFromName: () => "id", get: () => stub } } as never)!;
    await l.allow("1.2.3.4", 3);
    expect(calls).toEqual([["1.2.3.4", 3]]);
  });
});

describe("chooseLimiter", () => {
  it("memory only when explicit", () => {
    expect(chooseLimiter({ LIMITER: "memory" } as never)).not.toBeNull();
  });
  it("unset/unknown without DO binding fails closed (null)", () => {
    expect(chooseLimiter({} as never)).toBeNull();
    expect(chooseLimiter({ LIMITER: "bogus" } as never)).toBeNull();
  });
  it("uses the DO binding when present", async () => {
    const calls: string[] = [];
    const stub = { allow: async (ip: string) => (calls.push(ip), true) };
    const ns = { idFromName: () => "id", get: () => stub };
    const l = chooseLimiter({ LIMITER_DO: ns } as never)!;
    expect(await l.allow("1.2.3.4")).toBe(true);
    expect(calls).toEqual(["1.2.3.4"]);
  });
});

function mapStore() {
  const m = new Map<string, { count: number; exp: number }>();
  const store: CounterStore = {
    get: (k) => m.get(k)?.count ?? 0,
    set: (k, count, exp) => void m.set(k, { count, exp }),
    prune: (now) => {
      for (const [k, v] of m) if (v.exp <= now) m.delete(k);
    },
  };
  return { m, store };
}

describe("checkAndIncrement (Durable Object core)", () => {
  const DAY = 86400000;
  it("10 per 10-minute window boundary", () => {
    const { store } = mapStore();
    const t0 = 5 * DAY + 1000;
    for (let i = 0; i < 10; i++) expect(checkAndIncrement(store, "h", t0, DEFAULT_LIMITS)).toBe(true);
    expect(checkAndIncrement(store, "h", t0, DEFAULT_LIMITS)).toBe(false);
    expect(checkAndIncrement(store, "h", t0 + 600000, DEFAULT_LIMITS)).toBe(true);
  });
  it("50 per UTC day per IP", () => {
    const { store } = mapStore();
    let ok = 0;
    for (let i = 0; i < 80; i++) if (checkAndIncrement(store, "h", 5 * DAY + i * 600000 % DAY, DEFAULT_LIMITS)) ok++;
    expect(ok).toBe(50);
  });
  it("300 per UTC day global, then rolls over at UTC midnight", () => {
    const { store } = mapStore();
    const t = 5 * DAY + 100;
    let ok = 0;
    for (let i = 0; i < 400; i++) if (checkAndIncrement(store, `ip${i}`, t, DEFAULT_LIMITS)) ok++;
    expect(ok).toBe(300);
    expect(checkAndIncrement(store, "fresh", 6 * DAY, DEFAULT_LIMITS)).toBe(true);
  });
  it("denied requests consume nothing", () => {
    const { m, store } = mapStore();
    const t = 5 * DAY;
    for (let i = 0; i < 10; i++) checkAndIncrement(store, "h", t, DEFAULT_LIMITS);
    const before = m.get(`g:5`)!.count;
    checkAndIncrement(store, "h", t, DEFAULT_LIMITS);
    expect(m.get(`g:5`)!.count).toBe(before);
  });
  it("prunes expired rows", () => {
    const { m, store } = mapStore();
    checkAndIncrement(store, "h", 5 * DAY, DEFAULT_LIMITS);
    expect(m.size).toBe(3);
    checkAndIncrement(store, "h2", 7 * DAY, DEFAULT_LIMITS);
    expect([...m.keys()].every((k) => k.includes(":7") || k === "g:7" || k.includes(`:${Math.floor(7 * DAY / 600000)}`))).toBe(true);
    expect(m.size).toBe(3);
  });
  it("cost 3 on a fresh store sets window, day and global to 3", () => {
    const { m, store } = mapStore();
    expect(checkAndIncrement(store, "h", 5 * DAY, DEFAULT_LIMITS, 3)).toBe(true);
    expect([...m.values()].map((v) => v.count)).toEqual([3, 3, 3]);
  });
  it("a cost-3 request at window count 8 is refused whole; cost 1 at 9 is allowed", () => {
    const { m, store } = mapStore();
    const t = 5 * DAY;
    for (let i = 0; i < 8; i++) checkAndIncrement(store, "h", t, DEFAULT_LIMITS);
    expect(checkAndIncrement(store, "h", t, DEFAULT_LIMITS, 3)).toBe(false);
    expect([...m.values()].map((v) => v.count)).toEqual([8, 8, 8]);
    checkAndIncrement(store, "h", t, DEFAULT_LIMITS); // 9
    expect(checkAndIncrement(store, "h", t, DEFAULT_LIMITS)).toBe(true); // 10
  });
  it("stores no raw IP", async () => {
    const { m, store } = mapStore();
    const h = await hashIp("203.0.113.7", 5);
    checkAndIncrement(store, h, 5 * DAY, DEFAULT_LIMITS);
    expect([...m.keys()].join(" ")).not.toContain("203.0.113.7");
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(await hashIp("203.0.113.7", 6)).not.toBe(h);
  });
});
