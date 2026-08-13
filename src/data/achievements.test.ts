import { describe, expect, it } from "vitest";
import { achievements } from "./achievements";

describe("achievements data", () => {
  it("includes the Smart India Hackathon win and CEH certification", () => {
    const titles = achievements.map((entry) => entry.title);
    expect(titles).toContain("1st Place — Smart India Hackathon 2023");
    expect(titles).toContain("Certified Ethical Hacker (CEH)");
  });
});
