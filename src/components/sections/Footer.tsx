import { Github, Linkedin, Mail } from "lucide-react";
import { profile } from "@/data/profile";
import { Section } from "@/components/ui/Section";
import { EmailLink } from "@/components/ui/EmailLink";

const btn =
  "inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium transition-colors duration-200";
const secondary = `${btn} border-line text-ink hover:border-accent`;

export function Footer() {
  return (
    <footer>
      <Section id="contact" title="Contact">
        <div className="flex flex-wrap gap-3">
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
      </Section>
      <p className="border-t border-line py-6 text-center text-sm text-ink-muted">
        © {new Date().getFullYear()} {profile.name}
      </p>
    </footer>
  );
}
