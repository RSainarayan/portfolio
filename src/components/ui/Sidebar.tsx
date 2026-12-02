import type { ReactNode } from "react";
import { profile } from "@/data/profile";
import { Badge } from "@/components/ui/Badge";
import { SectionNav } from "@/components/ui/SectionNav";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { ContactLinks } from "@/components/ui/ContactLinks";

export function Sidebar({ children }: { children?: ReactNode }) {
  return (
    <header className="py-12 text-left lg:sticky lg:top-0 lg:flex lg:h-screen lg:overflow-y-auto lg:-ml-1.5 lg:w-[40%] lg:shrink-0 lg:flex-col lg:justify-between lg:px-1.5 lg:py-24">
      <div className="flex flex-col gap-6">
        <div>
          <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">{profile.name}</h1>
          <p className="mt-3 text-xl text-ink">{profile.headline}</p>
          <p className="mt-4 max-w-md text-base leading-relaxed text-ink-muted">{profile.pitch}</p>
          <div className="mt-5">
            <span id="primary-stack-label" className="block text-xs text-ink-muted">
              Primary stack
            </span>
            <ul
              aria-labelledby="primary-stack-label"
              className="mt-1 flex flex-wrap font-mono text-xs text-ink-muted"
            >
              {profile.primaryStack.map((item) => (
                <li key={item} className="whitespace-nowrap not-last:after:mx-2 not-last:after:content-['·'/'']">
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge dot>{profile.availability}</Badge>
          <Badge>{profile.location}</Badge>
        </div>
        <div className="hidden lg:block">
          <SectionNav orientation="vertical" />
        </div>
        <div className="flex items-center gap-3">
          <div className="hidden lg:block">{children}</div>
          <div className="hidden lg:block">
            <ThemeToggle />
          </div>
        </div>
      </div>
      <div className="mt-8">
        <ContactLinks />
      </div>
    </header>
  );
}
