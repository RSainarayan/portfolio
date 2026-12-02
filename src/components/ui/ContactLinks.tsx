import { Github, Linkedin, Mail } from "lucide-react";
import { profile } from "@/data/profile";
import { ExternalLink } from "@/components/ui/ExternalLink";
import { EmailLink } from "@/components/ui/EmailLink";

const btn =
  "inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium transition-colors duration-200";
const secondary = `${btn} border-line text-ink hover:border-accent hover:text-accent`;

export function ContactLinks() {
  return (
    <div className="flex flex-wrap gap-3">
      <EmailLink className={`${btn} border-accent bg-accent text-canvas hover:opacity-90`}>
        <Mail aria-hidden="true" size={18} />
        <span>Email</span>
      </EmailLink>
      <ExternalLink href={profile.links.linkedin} className={secondary}>
        <Linkedin aria-hidden="true" size={18} />
        <span>LinkedIn</span>
      </ExternalLink>
      <ExternalLink href={profile.links.github} className={secondary}>
        <Github aria-hidden="true" size={18} />
        <span>GitHub</span>
      </ExternalLink>
    </div>
  );
}
