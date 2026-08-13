import { Section } from "@/components/ui/Section";
import { Card } from "@/components/ui/Card";
import { RevealOnScroll } from "@/components/ui/RevealOnScroll";
import { experience } from "@/data/experience";

export function Experience() {
  return (
    <Section id="experience" eyebrow="Experience" title="Where I've worked">
      <div className="flex flex-col gap-6">
        {experience.map((entry, index) => (
          <RevealOnScroll key={entry.company} delay={index * 0.1}>
            <Card>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-xl font-semibold text-ink">
                  {entry.role} · {entry.company}
                </h3>
                <span className="font-mono text-xs text-ink-muted">{entry.period}</span>
              </div>
              <p className="mt-1 font-mono text-xs text-ink-muted">{entry.location}</p>
              <ul className="mt-4 flex flex-col gap-2">
                {entry.bullets.map((bullet) => (
                  <li key={bullet} className="flex gap-2 text-ink-muted">
                    <span className="text-accent">›</span>
                    <span>{bullet}</span>
                  </li>
                ))}
              </ul>
            </Card>
          </RevealOnScroll>
        ))}
      </div>
    </Section>
  );
}
