import type { ReactNode } from "react";

export function Card({ title, children, footer }: { title: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <article className="lift flex h-full flex-col rounded-xl border border-line bg-surface p-5">
      <h3 className="text-lg font-semibold">{title}</h3>
      <div className="mt-2 text-ink-muted">{children}</div>
      {footer ? <div className="mt-3 flex flex-wrap gap-2">{footer}</div> : null}
    </article>
  );
}
