export interface Stint {
  title: string;
  place: string;
  period: string;
}
export interface Job {
  company: string;
  period: string;
  role: string;
  stints: Stint[];
  bullets: string[];
}

export const experience: Job[] = [
  {
    company: "Egtrade",
    period: "Feb 2024 – Present",
    role: "Technical Lead · Software Engineer",
    stints: [
      { title: "Software Engineer (Part-Time)", place: "Melbourne", period: "Jul 2025 – Present" },
      { title: "Offshore Contractor", place: "India", period: "Feb 2024 – Apr 2025" },
    ],
    bullets: [
      "Built an LLM-powered search engine for the Local Shipment Delivery Scheduler, and AI agents with LangChain and LangGraph, RAG and MCP.",
      "Built AI-powered automation with custom Claude skills that diagnoses and fixes erroring Amazon Marketplace listings, with human approval steps and agent permission limits.",
      "Lead end-to-end full-stack delivery as technical lead, turning client requirements into React microfrontends backed by Java Spring Boot and TypeScript/Node.js microservices.",
      "Design and version REST and GraphQL APIs integrating Shopify, Kmart/Mirakl, carriers (AusPost eParcel, MYFASTWAY, DIRECTFREIGHT) and warehouse systems.",
      "Deploy on AWS ECS and EC2 with Terraform, Docker and GitHub Actions CI/CD, using feature flags and rollbacks, and publish APIs through Azure API Management.",
      "Led the company's public website in React, and built an order analytics dashboard and a Power BI revenue forecasting dashboard.",
      "Lead root-cause analysis on production issues such as a manifest-creation race condition, and write unit and end-to-end tests with Jest and Playwright.",
    ],
  },
];
