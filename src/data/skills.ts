export interface SkillGroup {
  category: string;
  items: string[];
}

export const skills: SkillGroup[] = [
  {
    category: "Languages & Frameworks",
    items: ["React", "Next.js", "TypeScript", "Node.js", "Java", "Spring Boot"],
  },
  {
    category: "Cloud & DevOps",
    items: ["AWS EC2", "AWS S3", "AWS RDS", "AWS CodeDeploy", "CI/CD", "Docker"],
  },
  {
    category: "Security",
    items: [
      "Certified Ethical Hacker (CEH)",
      "Information Security Engineering",
      "NMap",
      "Burp Suite",
      "Wireshark",
    ],
  },
  {
    category: "Databases",
    items: ["MySQL", "MongoDB", "Database Integrity"],
  },
];
