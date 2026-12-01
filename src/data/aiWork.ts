export interface AiItem {
  title: string;
  summary: string;
  tech: string[];
}

export const aiWork: AiItem[] = [
  {
    title: "LLM-powered search engine",
    summary: "Built an LLM-powered search engine for the Local Shipment Delivery Scheduler.",
    tech: ["LLM"],
  },
  {
    title: "AI agents with LangChain & LangGraph",
    summary: "Built AI agents with LangChain and LangGraph, RAG and MCP.",
    tech: ["LangChain", "LangGraph", "RAG", "MCP"],
  },
  {
    title: "Claude-skills listing automation",
    summary:
      "Built AI-powered automation with custom Claude skills that diagnoses and fixes erroring Amazon Marketplace listings, with human approval steps and agent permission limits.",
    tech: ["Custom Claude skills", "Human approval steps", "Agent permissions"],
  },
];
