import { Wind } from "lucide-react";
import { useLanguage, formatString } from "@/contexts/LanguageContext";
import type { Units } from "@/lib/units";
import { formatWindSpeed } from "@/lib/units";

/** Convert a wind bearing (0-360°, 0 = N) to a compass abbreviation. */
function windCompass(deg: number): string {
  if (deg == null || isNaN(deg)) return "—";
  const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  // Normalize to [0, 360) so 360° maps back to N (index 0), then bucket by 45°
  // and clamp the max index to 7 so 359° lands on NW instead of wrapping to N.
  const normalized = ((deg % 360) + 360) % 360;
  return dirs[Math.min(Math.round(normalized / 45), 7)];
}

/* ── Wind: single-row kicker | arrow + degrees + speed ──────────────
 * Convention: the arrow points where the wind is blowing TOWARD, not
 * where it's coming from. The API gives the meteorological "from"
 * angle (0° = wind from north); we flip 180° to get the "toward"
 * bearing. Compass label uses the same toward-bearing so the arrow,
 * label, and degree number all agree on direction.
 */
export function WindCompass({
  deg, speed, label, empty, unitLabel, units,
}: { deg: number; speed: number; label: string; empty: boolean; unitLabel: string; units: Units }) {
  const { t } = useLanguage();
  const towardDeg = ((deg ?? 0) + 180) % 360;
  return (
    <div className="flex items-center justify-between gap-3 flex-wrap">
      <span className="kicker text-muted-foreground inline-flex items-center gap-2">
        <Wind className="h-3.5 w-3.5" />
        {label}
      </span>
      <div className="flex items-center gap-3">
        <span className="font-display text-2xl md:text-3xl font-light tabular-nums leading-none">
          {empty ? '—' : formatWindSpeed(speed, units)}
          <span className="text-xs ml-1 text-muted-foreground/70 not-italic" style={{ fontFamily: "'Outfit', sans-serif" }}>
            {unitLabel}
          </span>
        </span>
        <div
          className="transition-transform duration-500"
          style={{ transform: `rotate(${towardDeg}deg)` }}
          aria-label={empty ? undefined : formatString(t('weather.windDirAria'), String(Math.round(towardDeg)), windCompass(towardDeg))}
        >
          <svg width="22" height="22" viewBox="0 0 48 48" role="img">
            <line x1="24" y1="40" x2="24" y2="10" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
            <polygon points="24,2 16,16 32,16" fill="currentColor" />
          </svg>
        </div>
        <span className="font-display text-xl md:text-2xl tabular-nums leading-none">
          {empty ? '—' : `${Math.round(towardDeg)}°`}
          <span className="ml-1 text-[0.625rem] uppercase tracking-[0.18em] text-muted-foreground/70 not-italic" style={{ fontFamily: "'Outfit', sans-serif" }}>
            {empty ? '' : windCompass(towardDeg)}
          </span>
        </span>
      </div>
    </div>
  );
}
