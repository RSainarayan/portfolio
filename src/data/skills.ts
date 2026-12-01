export interface SkillGroup {
  name: string;
  items: string[];
}

export const skills: SkillGroup[] = [
  {
    name: "Agentic AI",
    items: [
      "LangGraph",
      "LangChain",
      "multi-agent workflows",
      "RAG",
      "MCP servers and clients",
      "LLM APIs",
      "prompt engineering",
      "custom Claude skills",
      "human approval steps",
      "agent permissions",
    ],
  },
  { name: "AI dev tools", items: ["Claude Code", "Codex", "GitHub Copilot"] },
  {
    name: "Back end",
    items: [
      "Java (Spring Boot, WebFlux, Hibernate/JPA)",
      "Node.js",
      "Python (async, OOP)",
      "Kotlin",
      "REST",
      "GraphQL",
      "BFF",
      "microservices",
    ],
  },
  {
    name: "Front end",
    items: [
      "React",
      "TypeScript",
      "JavaScript",
      "Next.js",
      "Vue 3",
      "Angular",
      "microfrontends",
      "HTML",
      "CSS",
      "Electron",
    ],
  },
  {
    name: "Cloud and DevOps",
    items: [
      "AWS (ECS, EC2, Lambda, S3, SQS, EventBridge, Route 53)",
      "Azure (API Management, Azure DevOps)",
      "Google Cloud",
      "Terraform",
      "Docker",
      "Kubernetes",
      "GitHub Actions",
    ],
  },
  {
    name: "Databases",
    items: [
      "PostgreSQL",
      "SQL Server (stored procedures)",
      "MariaDB/MySQL",
      "Snowflake",
      "MongoDB",
      "DynamoDB",
    ],
  },
  {
    name: "Testing and security",
    items: ["Jest", "Vitest", "Playwright", "OAuth 2.0", "JWT", "secrets management", "least privilege", "CEH"],
  },
];
