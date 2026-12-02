import { afterEach, describe, expect, it } from "vitest";
import { loadBlocklist } from "./privacy-blocklist.mjs";

const saved = process.env.PRIVACY_BLOCKLIST;
afterEach(() => {
  if (saved === undefined) delete process.env.PRIVACY_BLOCKLIST;
  else process.env.PRIVACY_BLOCKLIST = saved;
});

describe("loadBlocklist", () => {
  it("splits env patterns on newlines and || and compiles them case-insensitively", () => {
    process.env.PRIVACY_BLOCKLIST = "alpha||beta\ngamma";
    const res = loadBlocklist();
    expect(res.map((r) => r.source)).toEqual(["alpha", "beta", "gamma"]);
    expect(res.every((r) => r.flags.includes("i"))).toBe(true);
  });

  it("reports an invalid pattern by number only, never its source", () => {
    const bad = "secret(unclosed";
    process.env.PRIVACY_BLOCKLIST = `fine||${bad}`;
    let err;
    try {
      loadBlocklist();
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(Error);
    expect(err.message).toBe("Invalid privacy blocklist pattern #2");
    expect(err.message).not.toContain(bad);
    expect(err.message).not.toContain("secret");
    expect(err.cause).toBeUndefined();
    expect(String(err.stack)).not.toContain(bad);
  });
});
