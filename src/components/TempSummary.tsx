import { useLanguage, formatString } from "@/contexts/LanguageContext";
import { useUnits } from "@/contexts/UnitsContext";
import type { Units } from "@/lib/units";
import { toDisplayTemperature, formatTemperature } from "@/lib/units";
import type { HourlyForecast } from "@/lib/weather";
import { formatInTimezone, appLocale } from "@/lib/utils";

/** Visible glyph when the 3h trend rounds to zero. Kept aria-hidden so
 *  assistive tech never announces a bare dash; an sr-only "no change" copy
 *  carries the meaning in the content, and the group's aria-label spells
 *  out the full sentence (a "0°" claim would read as noise). */
const STEADY_TREND_GLYPH = '–';

/** Normalize an hourly entry's time at the persistence boundary: the live
 *  parser hands out Date instances, but query-cache hydration from
 *  localStorage returns the same field as an ISO string. TS types it as
 *  Date, so the runtime check is what keeps .getTime() safe. */
function toTimeMs(time: Date): number {
  return time instanceof Date ? time.getTime() : new Date(time).getTime();
}

/** Temperature change (whole display degrees) from the current hour to
 *  the entry ~3 hours later. Clamps the target to the last available entry
 *  near the end of the nowcast horizon. Returns null when there is no
 *  future hour to compare against — including when the target hour has
 *  already passed, which happens when Index feeds a stale persisted
 *  snapshot (offline/cache): "3° warmer by 11:00 AM" would be a lie at
 *  11:05. Rounds each endpoint in the active unit system (convert before
 *  rounding) so the delta matches what the thermometer reads. */
function hourlyTrendDelta(hourly: HourlyForecast[], units: Units, now = Date.now()): number | null {
  if (hourly.length < 2) return null;
  const target = hourly[Math.min(3, hourly.length - 1)];
  const targetMs = toTimeMs(target.time);
  if (!Number.isFinite(targetMs) || targetMs <= now) return null;
  return toDisplayTemperature(target.temperature, units)
    - toDisplayTemperature(hourly[0].temperature, units);
}

/** Muted one-liner under the hero: "Now 28° · L 24°C · H 32°C · 3° warmer by
 *  03:00 PM". The actual temperature answers "what does the thermometer
 *  read right now?" — the hero deliberately shows apparent temperature
 *  (kicker above it), so the reading belongs on this caption line, first.
 *  The low/high keep the day's envelope glanceable; the trend clause
 *  answers "hotter or cooler from here?" without the misleading position
 *  marker the old range bar used. Hidden on empty data. */
export function TempSummary({
  low, high, actual, hourly, timezone, empty,
}: {
  low?: number; high?: number; actual: number; hourly: HourlyForecast[];
  timezone?: string; empty: boolean;
}) {
  const { language, t } = useLanguage();
  const { units } = useUnits();
  if (empty) return null;

  const lo = low ?? actual;
  const hi = high ?? actual;
  const nowStr = formatTemperature(actual, units);
  const loStr = formatTemperature(lo, units);
  const hiStr = formatTemperature(hi, units);

  const delta = hourlyTrendDelta(hourly, units);
  let trendText = '';
  let trendAria = '';
  if (delta != null) {
    // Rebuild a real Date from the (possibly string, post-hydration) time:
    // Intl.DateTimeFormat.format throws on strings, so pass a Date.
    const targetDate = new Date(toTimeMs(hourly[Math.min(3, hourly.length - 1)].time));
    const hour12 = language !== 'tc';
    const targetLabel = formatInTimezone(targetDate, appLocale(language), {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
      hour12,
    });
    if (delta === 0) {
      trendText = STEADY_TREND_GLYPH;
      trendAria = t('trend.steady');
    } else if (delta > 0) {
      trendText = formatString(t('trend.warmer'), String(delta), targetLabel);
      trendAria = trendText;
    } else {
      trendText = formatString(t('trend.cooler'), String(-delta), targetLabel);
      trendAria = trendText;
    }
  }

  const ariaLabel = `${t('temp.now')} ${nowStr}, ${t('temp.lo')} ${loStr}, ${t('temp.hi')} ${hiStr}`
    + (trendAria ? `, ${trendAria}` : '');
  return (
    <div
      data-testid="temp-summary"
      role="group"
      aria-label={ariaLabel}
      className="flex flex-wrap items-center justify-center gap-x-2 text-[0.625rem] uppercase tracking-[0.18em] text-muted-foreground/70 tabular-nums"
    >
      <span data-testid="temp-now">{t('temp.now')} {nowStr}</span>
      <span aria-hidden="true">·</span>
      <span>{t('temp.lo')} {loStr}</span>
      <span aria-hidden="true">·</span>
      <span>{t('temp.hi')} {hiStr}</span>
      {trendText && (
        <>
          <span aria-hidden="true">·</span>
          <span data-testid="temp-trend">
            {delta === 0 ? (
              <>
                <span aria-hidden="true">{STEADY_TREND_GLYPH}</span>
                <span className="sr-only">{t('trend.steady')}</span>
              </>
            ) : (
              trendText
            )}
          </span>
        </>
      )}
    </div>
  );
}
