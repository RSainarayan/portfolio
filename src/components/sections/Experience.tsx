import { experience } from "@/data/experience";
import { Section } from "@/components/ui/Section";

export function Experience() {
  return (
    <Section id="experience" title="Experience">
      <div className="space-y-8">
        {experience.map((job) => (
          <article key={job.company} className="lift rounded-xl border border-line bg-surface p-5 sm:p-6">
            <header className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-xl font-semibold">
                {job.company} <span className="font-normal text-ink-muted">· {job.role}</span>
              </h3>
              <p className="text-sm text-ink-muted">{job.period}</p>
            </header>
            <ul className="mt-4 space-y-1 text-sm text-ink-muted">
              {job.stints.map((s) => (
                <li key={s.title}>
                  <span className="font-medium text-ink">{s.title}</span> · {s.place} · <span>{s.period}</span>
                </li>
              ))}
            </ul>
            <ul className="mt-4 list-disc space-y-2 pl-5 text-ink-muted">
              {job.bullets.map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
          </article>
        ))}
      </div>
    </Section>
  );
}
