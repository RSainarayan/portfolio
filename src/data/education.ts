export interface EducationEntry {
  institution: string;
  credential: string;
  period: string;
  status?: string;
}

export const education: EducationEntry[] = [
  {
    institution: "Deakin University",
    credential: "Master of IT (Professional), Cybersecurity Specialization",
    period: "July 2025 – February 2027",
    status: "In progress",
  },
  {
    institution: "Sri Ramakrishna Engineering College",
    credential: "Bachelor of Engineering, Computer Engineering",
    period: "2020 – 2024",
  },
];
