import { projects } from "@/data/projects";
import { Section } from "@/components/ui/Section";
import { Card } from "@/components/ui/Card";
import { ExternalLink } from "@/components/ui/ExternalLink";
import { Badge } from "@/components/ui/Badge";

export function Projects() {
  return (
    <Section id="projects" title="Projects">
      <div className="grid gap-4 md:grid-cols-3">
        {projects.map((p) => {
          const hasFooter = p.tech.length > 0 || p.href;
          return (
            <div key={p.slug} data-project={p.slug} className="project-target">
              <Card
                title={p.title}
                footer={
                  hasFooter ? (
                    <>
                      {p.tech.map((t) => (
                        <Badge key={t}>{t}</Badge>
                      ))}
                      {p.href ? (
                        <ExternalLink
                          href={p.href}
                          className="inline-flex items-center gap-1 text-sm font-medium text-accent underline underline-offset-4"
                        >
                          View on GitHub
                        </ExternalLink>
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
            </div>
          );
        })}
      </div>
    </Section>
  );
}
