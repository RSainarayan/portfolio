import { navItems } from "@/lib/site";

export function Nav() {
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-canvas/90 backdrop-blur">
      <nav aria-label="Primary" className="mx-auto flex max-w-5xl items-center gap-4 px-4 sm:px-6">
        <a href="#main" aria-label="Sainarayan Rajasekaran — home" className="shrink-0 py-3 font-mono text-sm font-semibold text-accent">
          SR
        </a>
        <ul className="flex min-w-0 flex-1 gap-1 overflow-x-auto whitespace-nowrap py-2">
          {navItems.map((item) => (
            <li key={item.id}>
              <a
                href={`#${item.id}`}
                className="block rounded-md px-3 py-1.5 text-sm text-ink-muted transition-colors hover:text-ink"
              >
                {item.label}
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </header>
  );
}
