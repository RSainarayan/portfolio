import { describe, expect, it } from "vitest";
import { profile } from "./profile";

describe("profile data", () => {
  it("has a name and at least one rotating role", () => {
    expect(profile.name).toBe("Sainarayan Rajasekaran");
    expect(profile.roles.length).toBeGreaterThan(0);
  });

  it("has valid contact links", () => {
    expect(profile.email).toBe("shivank2002@gmail.com");
    expect(profile.links.linkedin).toMatch(/^https:\/\/www\.linkedin\.com\//);
    expect(profile.links.github).toMatch(/^https:\/\/github\.com\//);
  });

  it("does not expose a phone number or street address", () => {
    const serialized = JSON.stringify(profile);
    expect(serialized).not.toMatch(/\b\d[\d\s()+-]{7,}\d\b/); // phone-like digit runs
    expect(serialized).not.toMatch(/\b\d+\s+\w+\s+(street|st|road|rd|avenue|ave|lane|drive)\b/i); // street-address-like
  });
});
