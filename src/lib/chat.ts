export type Topic = "me" | "ai-work" | "experience" | "projects" | "skills" | "contact";

export const topics: { id: Topic; label: string; question: string; sectionId: string }[] = [
  { id: "me", label: "Me", question: "Who are you?", sectionId: "about" },
  { id: "ai-work", label: "AI work", question: "What do you build with AI?", sectionId: "ai-work" },
  { id: "experience", label: "Experience", question: "Where have you worked?", sectionId: "experience" },
  { id: "projects", label: "Projects", question: "What projects have you built?", sectionId: "projects" },
  { id: "skills", label: "Skills", question: "What's your tech stack?", sectionId: "skills" },
  { id: "contact", label: "Contact", question: "How can I contact you?", sectionId: "contact" },
];

/** Keywords match at the start of a word (so "relocat" covers relocate/relocation). */
const keywords: Record<Topic, string[]> = {
  me: ["who", "about", "yourself", "background", "education", "degree", "study"],
  "ai-work": ["ai", "agent", "llm", "langgraph", "langchain", "rag", "mcp", "claude"],
  experience: ["work", "job", "experience", "egtrade", "company", "role", "lead"],
  projects: ["project", "built", "fisher", "hackathon", "redback", "portfolio"],
  skills: ["skill", "stack", "tech", "python", "java", "typescript", "react", "aws", "cloud", "language"],
  contact: ["contact", "email", "hire", "reach", "linkedin", "github", "available", "availability", "contract", "relocat"],
};

/** Short acronyms must match the whole word ("ai" must not match "maintain"/"air"). */
const wholeWord = new Set(["ai", "rag", "mcp", "llm", "aws"]);

const matchers = (Object.keys(keywords) as Topic[]).map((topic) => ({
  topic,
  patterns: keywords[topic].map((k) => new RegExp(`\\b${k}${wholeWord.has(k) ? "\\b" : ""}`)),
}));

/**
 * Deterministic keyword routing. Every keyword is looked up in the lower-cased text;
 * the topic whose keyword appears EARLIEST in the text wins. If two topics tie on
 * position, the first topic in `topics` order wins. No match returns null.
 */
export function routeQuestion(text: string): Topic | null {
  const t = text.toLowerCase();
  let best: { topic: Topic; pos: number } | null = null;
  for (const { topic, patterns } of matchers) {
    for (const re of patterns) {
      const pos = t.search(re);
      if (pos >= 0 && (best === null || pos < best.pos)) best = { topic, pos };
    }
  }
  return best ? best.topic : null;
}
