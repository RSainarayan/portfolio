import { Section } from "@/components/ui/Section";

export function BuiltWith() {
  return (
    <Section id="built-with" title="How this site was built">
      <p className="max-w-3xl text-lg leading-relaxed text-ink-muted">
        This site was planned and built with a multi-agent AI workflow: an orchestrator coordinated separate agents for
        content (written only from my CV and my own confirmations), frontend, QA (tests, accessibility, mobile checks), fact-check and security
        review, and deployment through GitHub Actions. The site itself is static and runs no AI.
      </p>
    </Section>
  );
}
