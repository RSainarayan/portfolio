import type { ReactNode } from "react";

export function Card({ title, children, footer }: { title: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <article className="flex h-full flex-col rounded-xl border border-line bg-surface p-5 transition-colors duration-200 hover:border-accent">
      <h3 className="text-lg font-semibold">{title}</h3>
      <div className="mt-2 flex-1 text-ink-muted">{children}</div>
      {footer ? <div className="mt-4 flex flex-wrap gap-2">{footer}</div> : null}
    </article>
  );
}
