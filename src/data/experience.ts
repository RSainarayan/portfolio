export interface ExperienceEntry {
  company: string;
  role: string;
  period: string;
  location: string;
  bullets: string[];
}

export const experience: ExperienceEntry[] = [
  {
    company: "Egtrade",
    role: "Software Engineer",
    period: "July 2025 – Present",
    location: "Melbourne, VIC, Australia",
    bullets: [
      "Develop and deliver full-stack features across a React frontend and Spring Boot backend within an Agile product team, following SDLC best practices from design through deployment.",
      "Manage and govern AWS cloud infrastructure (EC2, S3, RDS) — access management, environment configuration, and performance monitoring — to keep production systems secure and reliable.",
      "Drive change management through structured code reviews, CI/CD pipeline governance, and sprint-based release controls, ensuring auditable and high-quality software delivery.",
      "Identify and resolve cloud infrastructure vulnerabilities and resource bottlenecks, maintaining system integrity, performance, and cost efficiency.",
      "Collaborate with cross-functional stakeholders to translate business requirements into scalable technology solutions, communicating technical risk to non-technical audiences.",
    ],
  },
  {
    company: "Digital Power Links",
    role: "Junior Software Engineer",
    period: "February 2024 – April 2025",
    location: "Coimbatore, India",
    bullets: [
      "Built responsive, SaaS-style React UI components for energy-sector web applications serving internal and external users across multiple platforms.",
      "Developed and maintained RESTful APIs using Java Spring Boot, implementing authentication controls and input validation to secure data exchange between services.",
      "Designed and governed relational and NoSQL database schemas (MySQL, MongoDB), applying access controls and data integrity practices across production systems.",
      "Deployed and managed scalable cloud-hosted applications on AWS (EC2, S3, RDS), applying the principle of least privilege and cloud security best practices.",
      "Participated in Agile ceremonies including sprint planning, daily stand-ups, and retrospectives.",
    ],
  },
];
