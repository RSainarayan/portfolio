import { describe, expect, it } from "vitest";
import { education } from "./education";

describe("education data", () => {
  it("lists Deakin University as in progress and Sri Ramakrishna as complete", () => {
    expect(education[0].institution).toBe("Deakin University");
    expect(education[0].status).toBe("In progress");
    expect(education[1].institution).toBe("Sri Ramakrishna Engineering College");
    expect(education[1].status).toBeUndefined();
  });
});
