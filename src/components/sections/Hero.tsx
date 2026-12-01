import { Github, Linkedin, Mail } from "lucide-react";
import { profile } from "@/data/profile";
import { Badge } from "@/components/ui/Badge";
import { EmailLink } from "@/components/ui/EmailLink";

const btn =
  "inline-flex items-center gap-2 rounded-lg border px-4 py-2.5 text-sm font-medium transition-colors";
const secondary = `${btn} border-line text-ink hover:border-accent hover:text-accent`;

export function Hero() {
  return (
    <section aria-label="Introduction" className="py-16 sm:py-24">
      <div className="mx-auto w-full max-w-5xl px-4 sm:px-6">
        <div className="hero-in flex flex-col gap-8 sm:flex-row sm:items-center">
          <div
            aria-hidden="true"
            className="flex h-24 w-24 shrink-0 items-center justify-center rounded-2xl border border-accent bg-surface font-mono text-3xl font-bold text-accent"
          >
            SR
          </div>
          <div className="min-w-0">
            <div className="mb-4 flex flex-wrap gap-2">
              <Badge>{profile.availability}</Badge>
              <Badge>{profile.location}</Badge>
            </div>
            <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">{profile.name}</h1>
            <p className="mt-3 text-xl text-ink sm:text-2xl">{profile.headline}</p>
            <p className="mt-2 font-mono text-sm text-ink-muted">{profile.stack}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <EmailLink className={`${btn} border-accent bg-accent text-canvas hover:opacity-90`}>
                <Mail aria-hidden="true" size={18} />
                <span>Email</span>
              </EmailLink>
              <a href={profile.links.linkedin} target="_blank" rel="noopener noreferrer" className={secondary}>
                <Linkedin aria-hidden="true" size={18} />
                <span>LinkedIn</span>
              </a>
              <a href={profile.links.github} target="_blank" rel="noopener noreferrer" className={secondary}>
                <Github aria-hidden="true" size={18} />
                <span>GitHub</span>
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
