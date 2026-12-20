import { Droplets } from "lucide-react";
import { useLanguage, formatString } from "@/contexts/LanguageContext";
import type { Units } from "@/lib/units";
import { mmToInches, formatPrecipitation, precipitationUnitLabel } from "@/lib/units";
import { RAINFALL_COLORS } from "@/lib/rainfallBands";

/* ── Rainfall bands ──────────────────────────────────────────────────
   Deliberately one bucket above the nowcast map legend: the map's first
   bucket is 0.2 – 0.5 mm, while this chart treats anything under 0.5 mm
   as "trace" (no band lit) — an hourly-chart distinction, not a nowcast
   threshold. Colors come from the shared RAINFALL_COLORS palette so the
   same amount reads as the same hue on chart and map; the chart's six
   bands map to palette indices 0-4 and 6, skipping the map-only 20-30
   slot (#ff0844). */
type RainBand = { max: number; color: string; label: string };

const RAINFALL_BANDS: RainBand[] = [
  { max: 2,         color: RAINFALL_COLORS[0], label: "0.5 – 2 mm" },
  { max: 5,         color: RAINFALL_COLORS[1], label: "2 – 5 mm" },
  { max: 10,        color: RAINFALL_COLORS[2], label: "5 – 10 mm" },
  { max: 20,        color: RAINFALL_COLORS[3], label: "10 – 20 mm" },
  { max: 30,        color: RAINFALL_COLORS[4], label: "20 – 30 mm" },
  { max: Infinity,  color: RAINFALL_COLORS[6], label: "> 30 mm" },
];

// US-mode variant — same colors as the metric bands (HKO-defined) but labels
// show inch thresholds so the band the marker lights up reads in the active
// unit system. Thresholds are the inch-equivalent of the metric ones.
const RAINFALL_BANDS_US: RainBand[] = [
  { max: 0.08,      color: RAINFALL_COLORS[0], label: "0.02 – 0.08 in" },
  { max: 0.2,       color: RAINFALL_COLORS[1], label: "0.08 – 0.2 in" },
  { max: 0.4,       color: RAINFALL_COLORS[2], label: "0.2 – 0.4 in" },
  { max: 0.8,       color: RAINFALL_COLORS[3], label: "0.4 – 0.8 in" },
  { max: 1.2,       color: RAINFALL_COLORS[4], label: "0.8 – 1.2 in" },
  { max: Infinity,  color: RAINFALL_COLORS[6], label: "> 1.2 in" },
];

function rainfallBandIndexFor(mm: number, units: Units): number {
  if (!isFinite(mm) || mm < 0) return -1;
  // Look up against the active bands array. In US mode, compare against inch
  // thresholds (after converting mm to inches); otherwise compare against
  // metric thresholds directly. Mixing the two arrays by index without
  // conversion mis-lights bands (e.g. 5 mm → 0.197 in → "0.08–0.2 in",
  // NOT band index 2 of the inch array which would be "0.2–0.4 in").
  const bands = units === 'us' ? RAINFALL_BANDS_US : RAINFALL_BANDS;
  const value = units === 'us' ? mmToInches(mm) : mm;
  // "Below the lowest band" — 0.5 mm / 0.02 in. Match exactly to preserve
  // the HKO-source "trace" cutoff.
  const traceCutoff = units === 'us' ? 0.02 : 0.5;
  if (value < traceCutoff) return -1;
  for (let i = 0; i < bands.length; i++) {
    if (value <= bands[i].max) return i;
  }
  return bands.length - 1;
}

/* ── Precipitation: rainfall nowcast color bar with mm marker ──────── */
export function PrecipBar({
  mm, empty, units,
}: { mm: number; empty: boolean; units: Units }) {
  const { t } = useLanguage();
  // US mode uses inch labels/positions and an inch-equivalent max tick.
  const bands = units === 'us' ? RAINFALL_BANDS_US : RAINFALL_BANDS;
  const maxTick = units === 'us' ? 1.2 : 30;
  const displayValue = units === 'us' ? mmToInches(mm) : mm;
  const displayClamped = Math.max(0, Math.min(displayValue, maxTick));
  const posPct = (displayClamped / maxTick) * 100;
  // Compute the band index against the active bands array — never share
  // indices between metric and US arrays, their thresholds differ.
  const bandIndex = rainfallBandIndexFor(mm, units);
  // bandIndex === -1 means "no band lit" (precipitation below the first
  // band's threshold). All segments render at the dim opacity in that case.
  const activeBand = bandIndex >= 0 ? bands[bandIndex] : undefined;
  const unitLabel = precipitationUnitLabel(units);
  const belowLabel = formatString(t('precip.belowTrace'), units === 'us' ? '0.02 in' : '0.5 mm');

  return (
    <div
      className="flex flex-col gap-3"
      aria-label={
        empty
          ? `${t('daily.precip')}: ${t('precip.unavailable')}`
          : `${t('daily.precip')}: ${formatPrecipitation(mm, units)} ${unitLabel}${activeBand ? `, ${activeBand.label}` : `, ${belowLabel}`}`
      }
    >
      <div className="flex items-center justify-between gap-2">
        <span className="kicker text-muted-foreground inline-flex items-center gap-2">
          <Droplets className="h-3.5 w-3.5" />
          {t('daily.precip')}
        </span>
        <span
          className="font-display text-2xl md:text-3xl font-light tabular-nums leading-none text-foreground inline-flex items-center gap-2"
        >
          {/* WCAG 1.4.3 — light band colors (#a0c4ff, #4facfe, #00f2fe, #f6d365)
              failed 4.5:1 on cream. Convey the active band via a colored
              swatch and keep the numeric value in the foreground color so it
              stays readable. Hide the swatch when empty or no band is lit. */}
          {!empty && activeBand && (
            <span
              className="inline-block h-3 w-3 rounded-sm border border-foreground/20"
              style={{ backgroundColor: activeBand.color }}
              aria-hidden="true"
            />
          )}
          {empty ? '—' : formatPrecipitation(mm, units)}
          <span className="text-xs ml-1 text-muted-foreground/70" style={{ fontFamily: "'Outfit', sans-serif" }}>
            {unitLabel}
          </span>
        </span>
      </div>
      <div className="relative h-2 overflow-hidden border border-foreground/15" aria-hidden="true">
        <div
          className="absolute inset-0 grid"
          style={{ gridTemplateColumns: `repeat(${bands.length}, minmax(0, 1fr))` }}
        >
          {bands.map((b, i) => (
            <div
              key={b.label}
              style={{
                backgroundColor: b.color,
                opacity: empty || bandIndex < 0 ? 0.18 : i === bandIndex ? 1 : 0.18,
                transition: "opacity 300ms ease-out",
              }}
              className="h-full"
            />
          ))}
        </div>
        {!empty && (
          <div
            className="absolute -top-1 h-5 w-0.5 bg-foreground"
            style={{ left: `${posPct}%`, boxShadow: "0 0 0 2px hsl(var(--background))" }}
          />
        )}
        {!empty && bandIndex >= 0 && (
          <div
            className="absolute pointer-events-none"
            style={{
              left: `${((bandIndex + 0.5) / bands.length) * 100}%`,
              top: '-14px',
              transform: 'translateX(-50%)',
              color: activeBand!.color,
            }}
          >
            <Droplets className="h-3 w-3" />
          </div>
        )}
      </div>
      <div className="flex justify-between text-[0.625rem] uppercase tracking-[0.18em] text-muted-foreground/50 tabular-nums">
        <span>{units === 'us' ? '0.02' : '0.5'}</span>
        <span>{units === 'us' ? '0.2' : '5'}</span>
        <span>{units === 'us' ? '0.4' : '10'}</span>
        <span>{units === 'us' ? '0.8' : '20'}</span>
        <span>{units === 'us' ? '1.2+' : '30+'}</span>
      </div>
    </div>
  );
}
