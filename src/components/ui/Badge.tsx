import type { ReactNode } from "react";

interface BadgeProps {
  children: ReactNode;
  variant?: "default" | "accent";
}

export function Badge({ children, variant = "default" }: BadgeProps) {
  const styles =
    variant === "accent"
      ? "border-accent/40 text-accent bg-accent/10"
      : "border-line text-ink-muted bg-surface";

  return (
    <span
      className={`inline-flex items-center rounded-full border px-3 py-1 font-mono text-xs ${styles}`}
    >
      {children}
    </span>
  );
}
