import { Mail, Linkedin, Github } from "lucide-react";
import { Section } from "@/components/ui/Section";
import { RevealOnScroll } from "@/components/ui/RevealOnScroll";
import { profile } from "@/data/profile";

const FORMSPREE_ENDPOINT = "https://formspree.io/f/REPLACE_WITH_YOUR_FORM_ID";

export function Contact() {
  return (
    <Section id="contact" eyebrow="Contact" title="Let's talk">
      <RevealOnScroll>
        <p className="max-w-xl text-ink-muted">
          I&apos;m open to internship, vacationer, and graduate opportunities in software
          engineering or technology risk. Reach out directly or send a message below.
        </p>

        <div className="mt-6 flex flex-wrap gap-4 font-mono text-sm">
          <a
            href={`mailto:${profile.email}`}
            className="flex items-center gap-2 text-accent hover:underline"
          >
            <Mail size={16} aria-hidden="true" />
            {profile.email}
          </a>
          <a
            href={profile.links.linkedin}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-2 text-accent hover:underline"
          >
            <Linkedin size={16} aria-hidden="true" />
            LinkedIn
          </a>
          <a
            href={profile.links.github}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-2 text-accent hover:underline"
          >
            <Github size={16} aria-hidden="true" />
            GitHub
          </a>
        </div>

        <form
          action={FORMSPREE_ENDPOINT}
          method="POST"
          className="mt-8 flex max-w-xl flex-col gap-4"
        >
          <label className="flex flex-col gap-1 font-mono text-xs text-ink-muted">
            Name
            <input
              type="text"
              name="name"
              required
              className="rounded-lg border border-line bg-surface px-4 py-2 text-ink focus:border-accent focus:outline-none"
            />
          </label>
          <label className="flex flex-col gap-1 font-mono text-xs text-ink-muted">
            Email
            <input
              type="email"
              name="email"
              required
              className="rounded-lg border border-line bg-surface px-4 py-2 text-ink focus:border-accent focus:outline-none"
            />
          </label>
          <label className="flex flex-col gap-1 font-mono text-xs text-ink-muted">
            Message
            <textarea
              name="message"
              rows={4}
              required
              className="rounded-lg border border-line bg-surface px-4 py-2 text-ink focus:border-accent focus:outline-none"
            />
          </label>
          <button
            type="submit"
            className="self-start rounded-lg bg-accent px-6 py-3 font-mono text-sm text-canvas transition-transform hover:scale-105"
          >
            Send message
          </button>
        </form>
      </RevealOnScroll>
    </Section>
  );
}
