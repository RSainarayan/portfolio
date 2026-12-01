import { profile } from "@/data/profile";

export function Footer() {
  return (
    <footer>
      <p className="border-t border-line py-6 text-center text-sm text-ink-muted">
        © {new Date().getFullYear()} {profile.name}
      </p>
    </footer>
  );
}
