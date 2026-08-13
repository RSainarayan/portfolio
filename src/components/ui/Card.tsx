import type { ReactNode } from "react";

interface CardProps {
  children: ReactNode;
  className?: string;
}

export function Card({ children, className = "" }: CardProps) {
  return (
    <div
      className={`rounded-xl border border-line bg-surface p-6 transition-all duration-300 hover:border-accent/50 hover:shadow-[0_0_24px_-8px_var(--color-accent)] ${className}`}
    >
      {children}
    </div>
  );
}
