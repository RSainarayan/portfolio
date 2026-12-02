import { navItems } from "@/lib/site";

export interface Command {
  id: string;
  label: string;
  group: "Go to" | "Actions";
  keywords: string[];
}

export function getCommands(): Command[] {
  return [
    ...navItems.map((n) => ({
      id: `go:${n.id}`,
      label: `Go to ${n.label}`,
      group: "Go to" as const,
      keywords: [n.id, "section", "jump"],
    })),
    { id: "copy-email", label: "Copy email", group: "Actions", keywords: ["mail", "contact", "address", "clipboard"] },
    { id: "open-linkedin", label: "Open LinkedIn", group: "Actions", keywords: ["social", "profile", "contact"] },
    { id: "open-github", label: "Open GitHub", group: "Actions", keywords: ["git", "code", "repos", "profile"] },
    { id: "toggle-theme", label: "Toggle dark / light theme", group: "Actions", keywords: ["appearance", "mode", "color"] },
  ];
}

export function filterCommands(cmds: Command[], query: string): Command[] {
  const q = query.trim().toLowerCase();
  if (!q) return cmds;
  return cmds.filter((c) => [c.label, ...c.keywords].some((s) => s.toLowerCase().includes(q)));
}
