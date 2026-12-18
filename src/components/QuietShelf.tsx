import type { LucideIcon } from "lucide-react";

/* ── Quiet shelf: expanded compact metrics below attention thresholds ── */
export type QuietKey = 'precip' | 'uv' | 'humidity' | 'wind' | 'aqhi';

export interface QuietItem {
  /** Metric identity, also the `quiet-${id}` data-testid. (Not `key` —
   *  that's a React reserved prop stripped from the component. */
  id: QuietKey;
  Icon: LucideIcon;
  /** Localized metric name, e.g. "Wind" / "風". */
  label: string;
  /** Localized, unit-formatted value, e.g. "2 km/h" / "0.2 mm". */
  value: string;
}

export function QuietShelf({ items, groupLabel }: { items: QuietItem[]; groupLabel: string }) {
  return (
    <div
      className="flex flex-wrap items-center gap-x-6 gap-y-3"
      role="group"
      aria-label={groupLabel}
    >
      {items.map((item) => (
        <QuietChip key={item.id} {...item} />
      ))}
    </div>
  );
}

function QuietChip({ id, Icon, label, value }: QuietItem) {
  return (
    <div
      data-testid={`quiet-${id}`}
      aria-label={`${label}: ${value}`}
      className="inline-flex items-center gap-1.5 text-[0.6875rem] uppercase tracking-[0.18em] tabular-nums text-muted-foreground"
    >
      <Icon className="h-4 w-4 shrink-0 text-muted-foreground/60" aria-hidden="true" />
      <span>
        {label} {value}
      </span>
    </div>
  );
}
