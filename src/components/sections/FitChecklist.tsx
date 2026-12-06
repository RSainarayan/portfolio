import type { FitItem, FitStatus } from "@/lib/chatProtocol";

const STATUS: Record<FitStatus, { mark: string; label: string }> = {
  matched: { mark: "✓", label: "matched" },
  partial: { mark: "~", label: "partly matched" },
  none: { mark: "✗", label: "no evidence on the site" },
};

/** The corpus passages carry no short label, so the passage id is the label. */
const evidenceLabel = (id: string) => id;

/** One row per requirement from the job description. Plain text only. */
export function FitChecklist({ items }: { items: FitItem[] }) {
  if (!items.length) return null;
  return (
    <ul className="space-y-2" aria-label="Fit against the job description">
      {items.map((it, i) => {
        const s = STATUS[it.status];
        return (
          <li key={i} className="flex gap-2">
            <span aria-hidden="true" className="w-4 shrink-0 text-center font-semibold text-accent">
              {s.mark}
            </span>
            <span className="min-w-0">
              <span className="text-ink">{it.requirement}</span>
              <span className="text-ink-muted"> — {s.label}</span>
              {it.evidence.length ? (
                <span className="block text-xs text-ink-muted">
                  Evidence:{" "}
                  {it.evidence.map((id, j) => (
                    <span key={id}>
                      {j ? ", " : ""}
                      <span>{evidenceLabel(id)}</span>
                    </span>
                  ))}
                </span>
              ) : null}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
