import { ExternalLink } from "lucide-react";
import { projects } from "@/data/projects";
import { Section } from "@/components/ui/Section";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";

export function Projects() {
  return (
    <Section id="projects" title="Projects">
      <div className="grid gap-4 md:grid-cols-3">
        {projects.map((p) => {
          const hasFooter = p.tech.length > 0 || p.href;
          return (
            <Card
              key={p.slug}
              title={p.title}
              footer={
                hasFooter ? (
                  <>
                    {p.tech.map((t) => (
                      <Badge key={t}>{t}</Badge>
                    ))}
                    {p.href ? (
                      <a
                        href={p.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-sm font-medium text-accent underline underline-offset-4"
                      >
                        View on GitHub <ExternalLink aria-hidden="true" size={14} />
                      </a>
                    ) : null}
                  </>
                ) : undefined
              }
            >
              <p>{p.summary}</p>
              {p.highlights ? (
                <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">
                  {p.highlights.map((h) => (
                    <li key={h}>{h}</li>
                  ))}
                </ul>
              ) : null}
            </Card>
          );
        })}
      </div>
    </Section>
  );
}
