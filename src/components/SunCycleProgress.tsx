import { useMemo } from "react";
import { Umbrella, UmbrellaOff, Sunrise, Sunset, Sun, Moon } from "lucide-react";
import { useLanguage, formatString } from "@/contexts/LanguageContext";
import { useMinuteTick } from "@/hooks/useMinuteTick";
import { formatInTimezone, appLocale } from "@/lib/utils";

/** HKO-only fallback seeds sun times with epoch-0 sentinels; anything at or
 *  before the epoch is no-data, not an event. JSON-persisted weather data
 *  carries these values as ISO strings, so normalize at this boundary. */
function toValidSunDate(value: Date | string | number | undefined | null): Date | undefined {
  const date = value instanceof Date ? value : value == null ? undefined : new Date(value);
  return date && Number.isFinite(date.getTime()) && date.getTime() > 0 ? date : undefined;
}

/** Format a whole-minute lead time the way the sun strip shows it:
 *  "in 3h 12m" / "in 3h" / "in 12m", or "now" under a minute. */
function formatSunCountdown(diffMin: number, t: (key: string, fallback?: string) => string): string {
  const hrs = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  if (diffMin < 1) return t('sun.now');
  if (hrs > 0 && mins > 0) return formatString(t('sun.inHoursMinutes'), String(hrs), String(mins));
  if (hrs > 0) return formatString(t('sun.inHours'), String(hrs));
  return formatString(t('sun.inMinutes'), String(mins));
}

type SunCycle = {
  kind: 'day' | 'night';
  /** Phase start: sunrise (day) or sunset (night). */
  start: Date;
  /** Phase end: sunset (day) or the next sunrise (night). */
  end: Date;
};

/**
 * Resolve the sun phase that contains `now` from the minute-exact daily
 * timestamps — never the API's 15-minute `is_day` grid.
 *
 * - Day: [sunrise, sunset) — progress = daylight elapsed.
 * - Evening night: [sunset, next sunrise). `nextSunrise` (tomorrow's,
 *   daily[1]) is preferred; without it today's sunrise + 24h stays
 *   approximately right (sunrise drifts ~1 min/day).
 * - Pre-dawn night: the current night began at YESTERDAY's sunset, which is
 *   not in the forecast; today's sunset − 24h is a close approximation
 *   (sunset also drifts ~1 min/day).
 *
 * Returns null when either boundary is missing or the span is inverted
 * (polar day/night edge cases: sunrise ≥ sunset) — callers hide the strip.
 */
function sunCycleFor(
  now: number,
  sunrise: Date,
  sunset: Date,
  nextSunrise: Date | undefined,
): SunCycle | null {
  const sr = sunrise.getTime();
  const ss = sunset.getTime();
  if (ss <= sr) return null; // No real daylight span — polar edge case.

  if (now < sr) {
    const start = new Date(ss - 24 * 3600_000); // ≈ yesterday's sunset
    if (start.getTime() >= sr) return null;
    return { kind: 'night', start, end: sunrise };
  }
  if (now < ss) {
    return { kind: 'day', start: sunrise, end: sunset };
  }
  const next = nextSunrise && nextSunrise.getTime() > ss
    ? nextSunrise
    : new Date(sr + 24 * 3600_000);
  if (next.getTime() <= ss) return null;
  return { kind: 'night', start: sunset, end: next };
}

/* Whole-bar gradients trace the sun's course so each bar reads left → right:
   the day bar goes warm daylight yellow (sunrise) through afternoon gold and
   orange into a light dusk blue (sunset); the night bar reverses it from
   dusk blue back through deep blue to a pale dawn gold (next sunrise). */
const DAY_GRADIENT = 'linear-gradient(90deg, #fde047 0%, #fbbf24 35%, #fb923c 65%, #60a5fa 100%)';
const NIGHT_GRADIENT = 'linear-gradient(90deg, #60a5fa 0%, #3b82f6 55%, #f59e0b 88%, #fde047 100%)';

/** Sun-cycle progress strip: daylight / night bar with time left. The
 *  active-phase bar above the hero, so users see the daylight context
 *  before the temperature and conditions. */
export function SunCycleProgress({
  sunrise, sunset, nextSunrise, timezone, needsUmbrella,
}: {
  sunrise?: Date | string | number | null;
  sunset?: Date | string | number | null;
  nextSunrise?: Date | string | number | null;
  timezone?: string;
  needsUmbrella?: boolean;
}) {
  const { language, t } = useLanguage();
  // Per-minute tick from the shared store, the same one LocalClock reads:
  // minute-aligned and re-synced on tab wake, so the countdown and marker
  // track the same wall clock the HH:MM display does — and flip day/night
  // exactly at sunrise/sunset even between data refreshes.
  const now = useMinuteTick();

  const sunriseDate = toValidSunDate(sunrise);
  const sunsetDate = toValidSunDate(sunset);
  const nextSunriseDate = toValidSunDate(nextSunrise);
  const cycle = useMemo(() => {
    if (!sunriseDate || !sunsetDate) return null;
    return sunCycleFor(now, sunriseDate, sunsetDate, nextSunriseDate);
  }, [now, sunriseDate, sunsetDate, nextSunriseDate]);

  if (!cycle) return null;

  const isDay = cycle.kind === 'day';
  const spanMs = cycle.end.getTime() - cycle.start.getTime();
  const pct = Math.min(1, Math.max(0, (now - cycle.start.getTime()) / spanMs));
  const locale = appLocale(language);
  const hour12 = language !== 'tc';
  const timeOptions: Intl.DateTimeFormatOptions = {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hour12,
  };
  const startTime = formatInTimezone(cycle.start, locale, timeOptions);
  const endTime = formatInTimezone(cycle.end, locale, timeOptions);
  // Time left until the phase ends (sunset by day, sunrise by night).
  const diffMin = Math.max(0, Math.floor((cycle.end.getTime() - now) / 60_000));
  const leftText = formatSunCountdown(diffMin, t);

  // Day reads left→right sunrise → sunset; night reads sunset → next sunrise.
  const PhaseIcon = isDay ? Sun : Moon;
  const StartIcon = isDay ? Sunrise : Sunset;
  const EndIcon = isDay ? Sunset : Sunrise;
  const phaseLabel = t(isDay ? 'sun.daylight' : 'sun.night');
  const startLabel = t(isDay ? 'daily.sunrise' : 'daily.sunset');
  const endLabel = t(isDay ? 'daily.sunset' : 'daily.sunrise');

  return (
    <div
      data-testid="sun-progress"
      data-phase={cycle.kind}
      role="group"
      className="cw-fade flex flex-col gap-3"
      aria-label={`${phaseLabel}: ${leftText}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="kicker text-muted-foreground inline-flex items-center gap-2">
          <PhaseIcon className="h-3.5 w-3.5" aria-hidden="true" />
          {phaseLabel}
        </span>
        <span className="font-display text-2xl md:text-3xl font-light tabular-nums leading-none">
          {leftText}
        </span>
      </div>
      <div
        className="relative h-2 border border-foreground/15"
        style={{ background: isDay ? DAY_GRADIENT : NIGHT_GRADIENT }}
        aria-hidden="true"
      >
        {/* Marker at the current time — umbrella icon on the daylight span. */}
        <span
          className="absolute top-1/2 h-6 w-6 -translate-x-1/2 -translate-y-1/2 text-foreground"
          style={{ left: `${pct * 100}%` }}
          aria-hidden
        >
          {needsUmbrella ? (
            <Umbrella className="h-6 w-6 border border-foreground bg-background p-0.5" strokeWidth={1.75} />
          ) : (
            <UmbrellaOff className="h-6 w-6 border border-foreground bg-background p-0.5" strokeWidth={1.75} />
          )}
        </span>
      </div>
      <div className="flex justify-between gap-3 text-[0.625rem] uppercase tracking-[0.18em] text-muted-foreground/60 tabular-nums">
        {/* Icons + bar colour already identify the day/night phase; the
            "Sunrise"/"Sunset" words are visual noise, so they stay
            screen-reader-only (sr-only) and never render on screen. */}
        <span className="inline-flex items-center gap-1.5">
          <StartIcon className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="whitespace-nowrap">
            <span className="sr-only">{startLabel} </span>{startTime}
          </span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <EndIcon className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="whitespace-nowrap">
            <span className="sr-only">{endLabel} </span>{endTime}
          </span>
        </span>
      </div>
    </div>
  );
}
