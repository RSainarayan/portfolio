import type { ReactNode } from "react";
import { ArrowUpRight } from "lucide-react";

export function ExternalLink({
  href,
  className,
  children,
}: {
  href: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={className}>
      {children}
      <ArrowUpRight aria-hidden="true" size={14} className="shrink-0" />
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}
