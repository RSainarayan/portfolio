export const profile: {
  name: string;
  headline: string;
  stack: string;
  primaryStack: string[];
  pitch: string;
  location: string;
  availability: string;
  about: string[];
  email: { user: string; domain: string };
  links: { linkedin: string; github: string };
} = {
  name: "Sainarayan Rajasekaran",
  headline: "AI Developer & Full-Stack Software Engineer",
  stack: "Agentic AI · Java · TypeScript · Python · Cloud",
  primaryStack: ["LangGraph", "RAG", "MCP", "Java", "TypeScript", "Python"],
  pitch:
    "Technical lead at Egtrade since February 2024. I build multi-agent AI workflows with LangGraph, RAG and MCP that run in production — and the Java, TypeScript and Python services behind them.",
  location: "Melbourne, VIC · Open to relocation",
  availability: "Open to contract roles",
  about: [
    "Technical lead at Egtrade since February 2024, taking solutions from client requirements and design through to production support.",
    "I build AI agents and multi-agent workflows with LangChain and LangGraph, RAG solutions, MCP servers and clients, and LLM-powered applications running in production — alongside Java Spring Boot, TypeScript/Node.js and Python services with React, Vue and Angular front ends, and REST and GraphQL APIs on AWS and Azure.",
    "I use AI coding agents every day and review AI-generated code critically, with a strong security focus as a Certified Ethical Hacker (CEH).",
  ],
  email: { user: "shivank2002", domain: "gmail.com" },
  links: {
    linkedin: "https://www.linkedin.com/in/sainarayan-r",
    github: "https://github.com/RSainarayan",
  },
};
