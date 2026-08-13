import { Section } from "@/components/ui/Section";
import { Badge } from "@/components/ui/Badge";
import { RevealOnScroll } from "@/components/ui/RevealOnScroll";
import { profile } from "@/data/profile";

export function About() {
  return (
    <Section id="about" eyebrow="About" title="Who I am">
      <RevealOnScroll>
        <p className="max-w-2xl text-ink-muted leading-relaxed">{profile.summary}</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Badge variant="accent">{profile.openTo}</Badge>
          <Badge>{profile.location}</Badge>
        </div>
      </RevealOnScroll>
    </Section>
  );
}
