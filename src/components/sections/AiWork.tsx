import { aiWork } from "@/data/aiWork";
import { Section } from "@/components/ui/Section";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";

export function AiWork() {
  return (
    <Section id="ai-work" title="AI & Agentic Work">
      <div className="grid gap-4 md:grid-cols-3">
        {aiWork.map((item) => (
          <Card
            key={item.title}
            title={item.title}
            footer={item.tech.map((t) => (
              <Badge key={t}>{t}</Badge>
            ))}
          >
            <p className="mb-2 text-xs font-medium uppercase tracking-wide text-accent">Professional work at Egtrade</p>
            <p>{item.summary}</p>
          </Card>
        ))}
      </div>
    </Section>
  );
}
