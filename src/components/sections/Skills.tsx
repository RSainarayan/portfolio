import { skills } from "@/data/skills";
import { Section } from "@/components/ui/Section";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";

export function Skills() {
  return (
    <Section id="skills" title="Skills">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {skills.map((g) => (
          <Card key={g.name} title={g.name}>
            <ul className="flex flex-wrap gap-2">
              {g.items.map((i) => (
                <li key={i}>
                  <Badge>{i}</Badge>
                </li>
              ))}
            </ul>
          </Card>
        ))}
      </div>
    </Section>
  );
}
