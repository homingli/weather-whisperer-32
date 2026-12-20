import { Droplet } from "lucide-react";

/* ── Humidity: thin gradient bar matching the other sections ──────── */
export function HumidityBar({ pct, label, empty }: { pct: number; label: string; empty: boolean }) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <span className="kicker text-muted-foreground inline-flex items-center gap-2">
          <Droplet className="h-3.5 w-3.5" />
          {label}
        </span>
        <span className="font-display text-2xl md:text-3xl font-light tabular-nums leading-none">
          {empty ? '—' : `${Math.round(pct)}%`}
        </span>
      </div>
      <div className="relative h-2 overflow-hidden border border-foreground/15">
        <div
          className="absolute inset-y-0 left-0 transition-[width] duration-700 ease-out"
          style={{
            width: `${pct}%`,
            background: "linear-gradient(90deg, #bae6fd 0%, #38bdf8 60%, #0284c7 100%)",
          }}
          aria-hidden
        />
      </div>
      <div className="flex justify-between text-[0.625rem] uppercase tracking-[0.18em] text-muted-foreground/50 tabular-nums">
        <span>0%</span><span>100%</span>
      </div>
    </div>
  );
}
