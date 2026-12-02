"use client";

import { navItems } from "@/lib/site";
import { useActiveSection } from "@/lib/useActiveSection";

const ids = navItems.map((i) => i.id);

export function SectionNav({ orientation }: { orientation: "vertical" | "horizontal" }) {
  const active = useActiveSection(ids);
  const vertical = orientation === "vertical";
  return (
    <nav aria-label="Sections" className={vertical ? undefined : "min-w-0 flex-1"}>
      <ul className={vertical ? "flex flex-col gap-1" : "flex gap-1 overflow-x-auto whitespace-nowrap"}>
        {navItems.map((item) => {
          const isActive = active === item.id;
          return (
            <li key={item.id}>
              <a
                href={`#${item.id}`}
                aria-current={isActive ? "true" : undefined}
                className={
                  vertical
                    ? `group flex items-center gap-3 py-1.5 text-sm font-medium transition-colors ${isActive ? "text-accent" : "text-ink-muted hover:text-ink"}`
                    : `block rounded-md px-3 py-1.5 text-sm transition-colors ${isActive ? "text-accent" : "text-ink-muted hover:text-ink"}`
                }
              >
                {vertical && (
                  <span
                    aria-hidden="true"
                    className={`h-px bg-current transition-[width] duration-200 motion-reduce:transition-none ${isActive ? "w-12" : "w-6 group-hover:w-10"}`}
                  />
                )}
                {item.label}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
