import type { ReactNode } from "react";

export function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  const headingId = `${id}-heading`;
  return (
    <section id={id} aria-labelledby={headingId} className="scroll-mt-20 py-16 sm:py-20">
      <div className="mx-auto w-full max-w-5xl px-4 sm:px-6">
        <h2 id={headingId} className="mb-8 text-2xl font-semibold tracking-tight sm:text-3xl">
          <span aria-hidden="true" className="mr-3 inline-block h-5 w-1 rounded bg-accent align-middle" />
          {title}
        </h2>
        {children}
      </div>
    </section>
  );
}
