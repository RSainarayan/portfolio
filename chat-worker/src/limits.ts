import type { Env } from "./index";

export interface Limiter {
  allow(ip: string): Promise<boolean>;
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
  const prune = (arr: number[], span: number, t: number) => arr.filter((x) => t - x < span);

  return {
    async allow(ip) {
      const t = now();
      const r = prune(recent.get(ip) ?? [], cfg.windowMs, t);
      const d = prune(daily.get(ip) ?? [], DAY_MS, t);
      global = prune(global, DAY_MS, t);
      recent.set(ip, r);
      daily.set(ip, d);
      if (r.length >= cfg.perWindow || d.length >= cfg.perDay || global.length >= cfg.globalPerDay) return false;
      r.push(t);
      d.push(t);
      global.push(t);
      return true;
    },
  };
}

interface RateLimitBinding {
  limit(opts: { key: string }): Promise<{ success: boolean }>;
}

/**
 * Adapter for Cloudflare's Rate Limiting binding (env.RATE_LIMITER).
 * verify against current Cloudflare docs before deploy (Task 10)
 */
export function bindingLimiter(env: Env): Limiter {
  const binding = (env as unknown as { RATE_LIMITER?: RateLimitBinding }).RATE_LIMITER;
  return {
    async allow(ip) {
      if (!binding) return false; // misconfigured: fail closed
      const { success } = await binding.limit({ key: ip });
      return success;
    },
  };
}

let sharedMemory: Limiter | undefined;

export function chooseLimiter(env: Env): Limiter {
  if (env.LIMITER === "binding") return bindingLimiter(env);
  return (sharedMemory ??= memoryLimiter());
}
