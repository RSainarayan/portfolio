export interface Credential {
  title: string;
  org: string;
  period?: string;
  detail?: string;
}

export const degrees: Credential[] = [
  {
    title: "Master of IT (Professional), Cybersecurity",
    org: "Deakin University",
    period: "Jul 2025 – Feb 2027 (expected)",
    detail: "Distinction average",
  },
  {
    title: "Bachelor of Engineering, Computer Science and Engineering",
    org: "Sri Ramakrishna Engineering College, India",
    period: "2020 – 2024",
    detail: "CGPA 8.0/10",
  },
];

export const certifications: Credential[] = [
  {
    title: "Certified Ethical Hacker (CEH)",
    org: "EC-Council",
    detail: "Renewal in progress",
  },
];

export const awards: Credential[] = [
  {
    title: "1st Place, Smart India Hackathon 2023",
    org: "Government of India",
    detail: "Fisher App, a real-time GPS coastal safety app",
  },
];
