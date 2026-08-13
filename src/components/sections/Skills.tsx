import { Section } from "@/components/ui/Section";
import { Badge } from "@/components/ui/Badge";
import { RevealOnScroll } from "@/components/ui/RevealOnScroll";
import { skills } from "@/data/skills";

export function Skills() {
  return (
    <Section id="skills" eyebrow="Skills" title="What I work with">
      <div className="grid gap-8 sm:grid-cols-2">
        {skills.map((group, index) => (
          <RevealOnScroll key={group.category} delay={index * 0.1}>
            <h3 className="font-mono text-sm uppercase tracking-widest text-ink-muted">
              {group.category}
            </h3>
            <div className="mt-3 flex flex-wrap gap-2">
              {group.items.map((item) => (
                <Badge key={item}>{item}</Badge>
              ))}
            </div>
          </RevealOnScroll>
        ))}
      </div>
    </Section>
  );
}
