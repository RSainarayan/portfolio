import { profile } from "@/data/profile";
import { Section } from "@/components/ui/Section";

export function About() {
  return (
    <Section id="about" title="About">
      <div className="max-w-3xl space-y-4 text-lg leading-relaxed text-ink-muted">
        {profile.about.map((p) => (
          <p key={p}>{p}</p>
        ))}
      </div>
    </Section>
  );
}
