import { Activity } from "lucide-react";
import { aqhiLevelFor } from "@/lib/hko-aqhi";
import { AQHI_BANDS } from "@/lib/weatherBands";
import type { AqhiBand } from "@/lib/weatherBands";
import { useLanguage } from "@/contexts/LanguageContext";

/* ── AQHI: color-coded chip with EPD health-risk level ──────────────── */
export function AqhiChip({
  index, band, label, station,
}: { index: number; band: AqhiBand; label: string; station?: string }) {
  const { t } = useLanguage();
  return (
    <div
      className="flex flex-col gap-3"
      aria-label={`${label}: ${index}, ${t(band.labelKey)}${station ? ` — ${station}` : ''}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="kicker text-muted-foreground inline-flex items-center gap-2">
          <Activity className="h-3.5 w-3.5" />
          {label}
        </span>
        <span className="font-display text-2xl md:text-3xl font-light tabular-nums leading-none">
          {index}
          <span
            className="text-xs ml-2 uppercase tracking-[0.18em] not-italic font-normal"
            style={{ fontFamily: "'Outfit', sans-serif", color: band.bg }}
          >
            {t(band.labelKey)}
          </span>
        </span>
      </div>
      <div className="relative flex h-2 overflow-hidden border border-foreground/15" aria-hidden="true">
        {AQHI_BANDS.map((b) => {
          const segActive = index != null && b.level === aqhiLevelFor(index);
          return (
            <div
              key={b.labelKey}
              className="flex-1 transition-opacity duration-300"
              style={{
                backgroundColor: b.bg,
                opacity: segActive ? 1 : 0.18,
              }}
            />
          );
        })}
      </div>
    </div>
  );
}
