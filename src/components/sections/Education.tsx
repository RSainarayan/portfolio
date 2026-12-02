import { degrees, certifications, awards, type Credential } from "@/data/education";
import { Section } from "@/components/ui/Section";
import { Card } from "@/components/ui/Card";

function Group({ label, items }: { label: string; items: Credential[] }) {
  return (
    <div>
      <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-ink-muted">{label}</h3>
      <div className="space-y-4">
        {items.map((c) => (
          <Card key={c.title} title={c.title} headingLevel={4}>
            <p>{c.org}</p>
            {c.period ? <p className="text-sm">{c.period}</p> : null}
            {c.detail ? <p className="text-sm">{c.detail}</p> : null}
          </Card>
        ))}
      </div>
    </div>
  );
}

export function Education() {
  return (
    <Section id="education" title="Education & Certifications">
      <div className="grid gap-8 md:grid-cols-3">
        <Group label="Education" items={degrees} />
        <Group label="Certifications" items={certifications} />
        <Group label="Awards" items={awards} />
      </div>
    </Section>
  );
}
