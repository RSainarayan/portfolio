import { Section } from "@/components/ui/Section";
import { Card } from "@/components/ui/Card";
import { RevealOnScroll } from "@/components/ui/RevealOnScroll";
import { education } from "@/data/education";
import { achievements } from "@/data/achievements";

export function EducationAchievements() {
  return (
    <Section id="education" eyebrow="Education & Achievements" title="Background">
      <div className="grid gap-10 md:grid-cols-2">
        <div>
          <h3 className="font-mono text-sm uppercase tracking-widest text-ink-muted">
            Education
          </h3>
          <div className="mt-4 flex flex-col gap-4">
            {education.map((entry) => (
              <RevealOnScroll key={entry.institution}>
                <Card>
                  <h4 className="font-semibold text-ink">{entry.institution}</h4>
                  <p className="mt-1 text-ink-muted">{entry.credential}</p>
                  <p className="mt-1 font-mono text-xs text-ink-muted">
                    {entry.period}
                    {entry.status ? ` · ${entry.status}` : ""}
                  </p>
                </Card>
              </RevealOnScroll>
            ))}
          </div>
        </div>

        <div>
          <h3 className="font-mono text-sm uppercase tracking-widest text-ink-muted">
            Achievements
          </h3>
          <div className="mt-4 flex flex-col gap-4">
            {achievements.map((entry) => (
              <RevealOnScroll key={entry.title}>
                <Card>
                  <h4 className="font-semibold text-ink">{entry.title}</h4>
                  {entry.detail && <p className="mt-1 text-ink-muted">{entry.detail}</p>}
                </Card>
              </RevealOnScroll>
            ))}
          </div>
        </div>
      </div>
    </Section>
  );
}
