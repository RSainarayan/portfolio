import type { ReactNode } from "react";

export function Card({
  title,
  children,
  footer,
  headingLevel = 3,
}: {
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  headingLevel?: 3 | 4;
}) {
  const Heading = headingLevel === 4 ? "h4" : "h3";
  return (
    <article className="lift flex h-full flex-col rounded-xl border border-line bg-surface p-5">
      <Heading className="text-lg font-semibold">{title}</Heading>
      <div className="mt-2 text-ink-muted">{children}</div>
      {footer ? <div className="mt-3 flex flex-wrap gap-2">{footer}</div> : null}
    </article>
  );
}
