export const SITE_URL = "https://rsainarayan.github.io/portfolio";

export function withBase(path: string): string {
  return `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}${path}`;
}

export const navItems: { id: string; label: string }[] = [
  { id: "about", label: "About" },
  { id: "ai-work", label: "AI Work" },
  { id: "experience", label: "Experience" },
  { id: "projects", label: "Projects" },
  { id: "skills", label: "Skills" },
  { id: "education", label: "Education" },
  { id: "contact", label: "Contact" },
];
