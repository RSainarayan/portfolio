import { describe, expect, it } from "vitest";
import { experience } from "./experience";

describe("experience data", () => {
  it("lists Egtrade and Digital Power Links in reverse-chronological order", () => {
    expect(experience[0].company).toBe("Egtrade");
    expect(experience[1].company).toBe("Digital Power Links");
  });

  it("gives every entry at least one achievement bullet", () => {
    experience.forEach((entry) => {
      expect(entry.bullets.length).toBeGreaterThan(0);
    });
  });
});
