"use client";

import { useEffect, useState, type ReactNode } from "react";
import { profile } from "@/data/profile";
import { ExternalLink } from "@/components/ui/ExternalLink";

export function EmailLink({ className, children }: { className?: string; children: ReactNode }) {
  const [href, setHref] = useState<string | undefined>(undefined);

  useEffect(() => {
    setHref(`mailto:${profile.email.user}@${profile.email.domain}`);
  }, []);

  return (
    <>
      <a href={href ?? "#contact"} className={className}>
        {children}
      </a>
      <noscript>
        <ExternalLink href={profile.links.linkedin}>Contact via LinkedIn</ExternalLink>
      </noscript>
    </>
  );
}
