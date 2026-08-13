import { Section } from "@/components/ui/Section";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { RevealOnScroll } from "@/components/ui/RevealOnScroll";
import { projects } from "@/data/projects";

export function Projects() {
  return (
    <Section id="projects" eyebrow="Projects" title="What I've built">
      <div className="grid gap-6 md:grid-cols-2">
        {projects.map((project, index) => (
          <RevealOnScroll key={project.slug} delay={index * 0.1}>
            <Card className={project.featured ? "border-accent/40" : ""}>
              {project.award && <Badge variant="accent">{project.award}</Badge>}
              <h3 className="mt-3 text-xl font-semibold text-ink">{project.title}</h3>
              <p className="mt-2 text-ink-muted">{project.description}</p>
              <div className="mt-4 flex flex-wrap gap-2">
                {project.tech.map((tech) => (
                  <Badge key={tech}>{tech}</Badge>
                ))}
              </div>
              {project.github && (
                <a
                  href={project.github}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-4 inline-block font-mono text-sm text-accent hover:underline"
                >
                  View on GitHub →
                </a>
              )}
            </Card>
          </RevealOnScroll>
        ))}
      </div>
    </Section>
  );
}
