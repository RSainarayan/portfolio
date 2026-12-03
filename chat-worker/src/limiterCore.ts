import type { LimitConfig } from "./limits";

/** Minimal counter store; the Durable Object backs it with SQLite, tests with a Map. */
export interface CounterStore {
  get(key: string): number;
  set(key: string, count: number, expiresAt: number): void;
  /** Delete rows whose expiresAt <= now. */
  prune(now: number): void;
}

const DAY_MS = 86400000;

export async function hashIp(ip: string, day: number): Promise<string> {
  const data = new TextEncoder().encode(`${ip}|${day}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Synchronous check-and-increment (atomic inside a Durable Object, which has no
 * await between read and write). Fixed windows: 10-minute window and UTC day.
 * Denied requests consume nothing.
 */
export function checkAndIncrement(store: CounterStore, ipHash: string, now: number, cfg: LimitConfig): boolean {
  store.prune(now);
  const day = Math.floor(now / DAY_MS);
  const win = Math.floor(now / cfg.windowMs);
  const dayEnd = (day + 1) * DAY_MS;
  const winEnd = (win + 1) * cfg.windowMs;
  const kWin = `w:${ipHash}:${win}`;
  const kDay = `d:${ipHash}:${day}`;
  const kGlobal = `g:${day}`;
  if (store.get(kWin) >= cfg.perWindow) return false;
  if (store.get(kDay) >= cfg.perDay) return false;
  if (store.get(kGlobal) >= cfg.globalPerDay) return false;
  store.set(kWin, store.get(kWin) + 1, winEnd);
  store.set(kDay, store.get(kDay) + 1, dayEnd);
  store.set(kGlobal, store.get(kGlobal) + 1, dayEnd);
  return true;
}
