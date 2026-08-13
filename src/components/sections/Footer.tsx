import { profile } from "@/data/profile";

export function Footer() {
  return (
    <footer className="border-t border-line px-6 py-8 text-center font-mono text-xs text-ink-muted">
      <p>
        © {new Date().getFullYear()} {profile.name}. Built with Next.js, deployed on Vercel.
      </p>
    </footer>
  );
}
