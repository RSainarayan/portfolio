import { describe, expect, it } from "vitest";
import { routeQuestion, topics } from "./chat";

describe("topics", () => {
  it("lists the six chips in order with section ids", () => {
    expect(topics.map((t) => [t.id, t.label, t.sectionId])).toEqual([
      ["me", "Me", "about"],
      ["ai-work", "AI work", "ai-work"],
      ["experience", "Experience", "experience"],
      ["projects", "Projects", "projects"],
      ["skills", "Skills", "skills"],
      ["contact", "Contact", "contact"],
    ]);
  });

  it("routes every preset question back to its own topic", () => {
    for (const t of topics) expect(routeQuestion(t.question)).toBe(t.id);
  });
});

describe("routeQuestion", () => {
  it.each([
    ["Tell me about yourself", "me"],
    ["Where did you study?", "me"],
    ["What agents have you shipped?", "ai-work"],
    ["do you use langgraph", "ai-work"],
    ["Where do you work?", "experience"],
    ["What did you do at Egtrade?", "experience"],
    ["Did you win a hackathon?", "projects"],
    ["Which languages do you know?", "skills"],
    ["Do you know AWS?", "skills"],
    ["What's your email?", "contact"],
    ["Would you relocate?", "contact"],
  ])("%s -> %s", (q, topic) => {
    expect(routeQuestion(q)).toBe(topic);
  });

  it.each([
    ["Tell me about Egtrade", "experience"],
    ["Tell me about your projects", "projects"],
    ["Tell me about your skills", "skills"],
    ["Tell me about yourself", "me"],
    ["Tell me about", "me"],
    ["Who are you?", "me"],
    ["the whole stack", "skills"],
    ["Are you open to work?", "contact"],
    ["Where are you based?", "contact"],
    ["Do you have a CV?", "me"],
  ])("weak keywords: %s -> %s", (q, topic) => {
    expect(routeQuestion(q)).toBe(topic);
  });

  it("does not treat 'whole' as 'who'", () => {
    expect(routeQuestion("whole thing")).toBeNull();
  });

  it("is case-insensitive and ignores punctuation", () => {
    expect(routeQuestion("HOW CAN I CONTACT YOU???")).toBe("contact");
    expect(routeQuestion("  ...rAg, MCP!  ")).toBe("ai-work");
  });

  it("routes availability questions to contact", () => {
    expect(routeQuestion("Are you available for contract work?")).toBe("contact");
  });

  it("breaks ties by the earliest keyword position, then topic order", () => {
    expect(routeQuestion("What's your Python experience?")).toBe("skills");
    expect(routeQuestion("Experience with python?")).toBe("experience");
  });

  it("does not match keywords inside other words", () => {
    expect(routeQuestion("maintain the plain train")).toBeNull();
  });

  it("returns null for gibberish and empty input", () => {
    expect(routeQuestion("asdf qwerty")).toBeNull();
    expect(routeQuestion("")).toBeNull();
    expect(routeQuestion("   ")).toBeNull();
  });
});
