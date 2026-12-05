import type { Env } from "./index";
import type { LimiterDO } from "./limiterDO";

export interface Limiter {
  /** `cost` is the request weight (default 1); a request that would exceed any limit is refused whole. */
  allow(ip: string, cost?: number): Promise<boolean>;
}

export interface LimitConfig {
  perWindow: number;
  windowMs: number;
  perDay: number;
  globalPerDay: number;
}

export const DEFAULT_LIMITS: LimitConfig = { perWindow: 10, windowMs: 600000, perDay: 50, globalPerDay: 300 };
const DAY_MS = 86400000;

/** In-memory limiter for tests and dev. Per-isolate only; not a production control. */
export function memoryLimiter(cfg: LimitConfig = DEFAULT_LIMITS, now: () => number = Date.now): Limiter {
  const recent = new Map<string, number[]>();
  const daily = new Map<string, number[]>();
  let global: number[] = [];
  let lastSweep = 0;
  const prune = (arr: number[], span: number, t: number) => arr.filter((x) => t - x < span);

  return {
    async allow(ip, cost = 1) {
      const t = now();
      if (t - lastSweep > cfg.windowMs) {
        lastSweep = t;
        for (const [k, v] of daily) {
          const kept = prune(v, DAY_MS, t);
          if (kept.length) daily.set(k, kept);
          else daily.delete(k);
        }
        for (const [k, v] of recent) {
          const kept = prune(v, cfg.windowMs, t);
          if (kept.length) recent.set(k, kept);
          else recent.delete(k);
        }
      }
      const r = prune(recent.get(ip) ?? [], cfg.windowMs, t);
      const d = prune(daily.get(ip) ?? [], DAY_MS, t);
      global = prune(global, DAY_MS, t);
      recent.set(ip, r);
      daily.set(ip, d);
      if (r.length + cost > cfg.perWindow || d.length + cost > cfg.perDay || global.length + cost > cfg.globalPerDay) {
        return false;
      }
      for (let i = 0; i < cost; i++) {
        r.push(t);
        d.push(t);
        global.push(t);
      }
      return true;
    },
  };
}

/** Limiter backed by the global LimiterDO (strict, shared across locations). */
export function doLimiter(ns: DurableObjectNamespace<LimiterDO>): Limiter {
  const stub = ns.get(ns.idFromName("global"));
  return {
    async allow(ip, cost = 1) {
      return stub.allow(ip, cost);
    },
  };
}

let sharedMemory: Limiter | undefined;

/** "memory" only for tests/local dev; anything else (including unset) fails closed to the DO. */
export function chooseLimiter(env: Env): Limiter | null {
  if (env.LIMITER === "memory") return (sharedMemory ??= memoryLimiter());
  return env.LIMITER_DO ? doLimiter(env.LIMITER_DO) : null;
}
