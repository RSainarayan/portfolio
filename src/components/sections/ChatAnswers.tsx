import type { ReactNode } from "react";
import { profile } from "@/data/profile";
import { aiWork } from "@/data/aiWork";
import { degrees, certifications } from "@/data/education";
import { experience } from "@/data/experience";
import { projects } from "@/data/projects";
import { skills } from "@/data/skills";
import { ExternalLink } from "@/components/ui/ExternalLink";
import { ContactLinks } from "@/components/ui/ContactLinks";
import type { Topic } from "@/lib/chat";

const label = "font-semibold text-ink";

const bodies: Record<Topic, () => ReactNode> = {
  me: () => (
    <>
      {profile.about.map((p) => (
        <p key={p}>{p}</p>
      ))}
      <ul className="space-y-1">
        {[...degrees, ...certifications].map((c) => (
          <li key={c.title}>
            <span className={label}>{c.title}</span> · {c.org}
            {c.period ? ` · ${c.period}` : ""}
          </li>
        ))}
      </ul>
    </>
  ),
  "ai-work": () => (
    <ul className="space-y-3">
      {aiWork.map((a) => (
        <li key={a.title}>
          <span className={label}>{a.title}</span>
          <br />
          {a.summary}
        </li>
      ))}
    </ul>
  ),
  experience: () => {
    const job = experience[0];
    return (
      <>
        <p>
          <span className={label}>{job.company}</span> · {job.role} · {job.period}
        </p>
        <ul className="space-y-1">
          {job.stints.map((s) => (
            <li key={s.title}>
              <span className={label}>{s.title}</span> · {s.place} · {s.period}
            </li>
          ))}
        </ul>
      </>
    );
  },
  projects: () => (
    <ul className="space-y-4">
      {projects.map((p) => (
        <li key={p.slug}>
          <span className={label}>{p.title}</span>
          <br />
          {p.summary}
          {p.highlights ? (
            <ul className="mt-1 list-disc space-y-1 pl-5">
              {p.highlights.map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ul>
          ) : null}
          {p.href ? (
            <p className="mt-1">
              <ExternalLink
                href={p.href}
                className="inline-flex min-h-6 items-center gap-1 font-medium text-accent underline underline-offset-4"
              >
                View on GitHub
              </ExternalLink>
            </p>
          ) : null}
        </li>
      ))}
    </ul>
  ),
  skills: () => (
    <ul className="space-y-2">
      {skills.map((g) => (
        <li key={g.name}>
          <span className={label}>{g.name}</span>: {g.items.join(", ")}
        </li>
      ))}
    </ul>
  ),
  contact: () => (
    <>
      <ContactLinks />
      <p>
        <span>{profile.availability}</span> · <span>{profile.location}</span>
      </p>
    </>
  ),
};

export function ChatAnswer({ topic, sectionId }: { topic: Topic; sectionId: string }) {
  return (
    <div className="space-y-3">
      {bodies[topic]()}
      <p>
        <a
          href={`#${sectionId}`}
          className="inline-flex min-h-11 items-center font-medium text-accent underline underline-offset-4"
        >
          See full section ↓
        </a>
      </p>
    </div>
  );
}
