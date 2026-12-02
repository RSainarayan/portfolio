import type { ReactNode } from "react";
import { SectionNav } from "@/components/ui/SectionNav";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

export function TopBar({ children }: { children?: ReactNode }) {
  return (
    <div className="sticky top-0 z-40 -mx-6 border-b border-line bg-canvas/90 px-6 backdrop-blur lg:hidden">
      <div className="flex items-center gap-2 py-2">
        <SectionNav orientation="horizontal" />
        {children}
        <ThemeToggle />
      </div>
    </div>
  );
}
