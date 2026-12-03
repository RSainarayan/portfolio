import { describe, it, expect } from "vitest";
import { isUsageLimit } from "./detect-limit.mjs";
import { nextTask } from "./next-task.mjs";

describe("isUsageLimit", () => {
  it("detects session limit message in JSON result", () => {
    const out = JSON.stringify({
      is_error: true,
      subtype: "success",
      result: "You've hit your session limit. Resets at 5pm.",
    });
    expect(isUsageLimit(1, out, "")).toBe(true);
  });
  it("detects weekly limit on stderr", () => {
    expect(isUsageLimit(1, "", "Error: You've hit your weekly limit")).toBe(true);
  });
  it("detects other documented messages", () => {
    expect(isUsageLimit(1, "", "Credit balance is too low")).toBe(true);
    expect(isUsageLimit(1, "", "Request rejected (429)")).toBe(true);
    expect(isUsageLimit(1, "", "monthly spend limit reached")).toBe(true);
  });
  it("ignores ordinary test failures", () => {
    expect(isUsageLimit(1, "Tests: 1 failed, 4 passed", "")).toBe(false);
  });
  it("ignores limit text on a successful run", () => {
    expect(isUsageLimit(0, '{"is_error":false,"result":"explained the rate limit"}', "")).toBe(false);
  });
});

describe("nextTask", () => {
  it("finds first unticked task", () => {
    const md = "- [x] Task 1: A\n- [ ] Task 1b: Runners (local + GitHub)\n- [ ] Task 2: B\n";
    expect(nextTask(md)).toEqual({ id: "1b", title: "Runners (local + GitHub)" });
  });
  it("returns null when all ticked", () => {
    expect(nextTask("- [x] Task 1: A\n- [x] Task 2: B\n")).toBeNull();
  });
});
