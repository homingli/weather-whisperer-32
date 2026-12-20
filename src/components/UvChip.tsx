import { Sun, AlertTriangle } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { UV_BANDS } from "@/lib/weatherBands";
import type { UvBand } from "@/lib/weatherBands";

/* ── UV index: color-coded chip with exposure level ────────────────── */
export function UvChip({
  uv, band, label, empty,
}: { uv: number | null; band: UvBand; label: string; empty: boolean }) {
  const { t } = useLanguage();
  // -1 when uv is null (band is the null sentinel); otherwise the index
  // of the active band inside UV_BANDS. Drives the icon overlay position.
  const activeIdx = UV_BANDS.indexOf(band);
  const showIcon = !empty && uv != null && activeIdx >= 0;
  return (
    <div
      className="flex flex-col gap-3"
      aria-label={
        empty || uv == null
          ? `${label}: ${t('uv.unavailable')}`
          : `${label}: ${uv.toFixed(1)}, ${t(band.labelKey)}`
      }
    >
      <div className="flex items-center justify-between gap-2">
        <span className="kicker text-muted-foreground inline-flex items-center gap-2">
          <Sun className="h-3.5 w-3.5" />
          {label}
        </span>
        <span className="font-display text-2xl md:text-3xl font-light tabular-nums leading-none">
          {empty || uv == null ? '—' : uv.toFixed(1)}
          {!empty && uv != null && (
            <span
              className="text-xs ml-2 uppercase tracking-[0.18em] not-italic font-normal"
              style={{ fontFamily: "'Outfit', sans-serif", color: band.bg }}
            >
              {t(band.labelKey)}
            </span>
          )}
        </span>
      </div>
      <div className="relative flex h-2 overflow-hidden border border-foreground/15" aria-hidden="true">
        {UV_BANDS.map((b, i) => {
          const priorMax = i > 0 ? UV_BANDS[i - 1].max : 0;
          const segActive = !empty && uv != null && uv > priorMax && uv <= b.max;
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
        {showIcon && (
          <div
            className="absolute pointer-events-none"
            style={{
              left: `${((activeIdx + 0.5) / 5) * 100}%`,
              top: '-14px',
              transform: 'translateX(-50%)',
              color: band.text,
            }}
          >
            <AlertTriangle className="h-3 w-3" />
          </div>
        )}
      </div>
    </div>
  );
}
