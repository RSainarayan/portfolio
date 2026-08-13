import type { ReactNode } from "react";

interface SectionProps {
  id: string;
  eyebrow?: string;
  title: string;
  subtitle?: string;
  children: ReactNode;
}

export function Section({ id, eyebrow, title, subtitle, children }: SectionProps) {
  return (
    <section id={id} className="scroll-mt-24 py-20 px-6 md:px-12 max-w-5xl mx-auto">
      <div className="mb-10">
        {eyebrow && (
          <p className="font-mono text-sm text-accent uppercase tracking-widest mb-2">
            {eyebrow}
          </p>
        )}
        <h2 className="text-3xl md:text-4xl font-semibold text-ink">{title}</h2>
        {subtitle && <p className="mt-3 text-ink-muted max-w-2xl">{subtitle}</p>}
      </div>
      {children}
    </section>
  );
}
