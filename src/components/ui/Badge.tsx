import type { ReactNode } from "react";

export function Badge({ children, dot = false }: { children: ReactNode; dot?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1 text-xs font-medium text-ink-muted">
      {dot ? <span aria-hidden="true" data-availability-dot className="status-dot" /> : null}
      {children}
    </span>
  );
}
