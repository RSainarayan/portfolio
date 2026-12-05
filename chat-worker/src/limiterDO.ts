import { DurableObject } from "cloudflare:workers";
import { checkAndIncrement, hashIp, type CounterStore } from "./limiterCore";
import type { Env } from "./index";
import { DEFAULT_LIMITS } from "./limits";

/** SQLite-backed, single global instance (idFromName("global")). Stores hashed IPs only. */
export class LimiterDO extends DurableObject {
  private store: CounterStore;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    const sql = ctx.storage.sql;
    sql.exec("CREATE TABLE IF NOT EXISTS counters (key TEXT PRIMARY KEY, count INTEGER NOT NULL, expires_at INTEGER NOT NULL)");
    this.store = {
      get: (key) => {
        const rows = sql.exec("SELECT count FROM counters WHERE key = ?", key).toArray();
        return rows.length ? Number(rows[0].count) : 0;
      },
      set: (key, count, expiresAt) => {
        sql.exec("INSERT OR REPLACE INTO counters (key, count, expires_at) VALUES (?, ?, ?)", key, count, expiresAt);
      },
      prune: (now) => {
        sql.exec("DELETE FROM counters WHERE expires_at <= ?", now);
      },
    };
  }

  async allow(ip: string, cost = 1): Promise<boolean> {
    const now = Date.now();
    const hash = await hashIp(ip, Math.floor(now / 86400000));
    return checkAndIncrement(this.store, hash, now, DEFAULT_LIMITS, cost); // sync: atomic
  }
}
