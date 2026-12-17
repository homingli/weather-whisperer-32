import { useEffect, useMemo, useState } from 'react';
import { getSunTimes, getZoneOffsetMinutes, type SunTimes } from '@/lib/solar-times';

export interface UseSunTimesResult {
  /** Memoized today/tomorrow pair — pass these as props, not fresh calls:
   *  per-render Date objects would defeat memo() on the consumers. Identity
   *  is stable within the city-local day; it rolls at the location's local
   *  midnight or when the city/timezone changes. */
  todaySun: SunTimes;
  tomorrowSun: SunTimes;
}

const NO_SUN_TIMES: SunTimes = { sunrise: null, sunset: null };

function computeSunTimes(
  latitude: number | undefined,
  longitude: number | undefined,
  timezone: string | undefined,
  dayOffset: number,
  nowMs: number,
): SunTimes {
  if (latitude == null || longitude == null) return NO_SUN_TIMES;
  const at = new Date(nowMs + dayOffset * 86_400_000);
  const tzOffset = getZoneOffsetMinutes(timezone, at);
  return getSunTimes(latitude, longitude, at, tzOffset);
}

const minuteBucket = (): number => Math.floor(Date.now() / 60_000);

/**
 * City-local noon of the calendar day `nowMs` falls in. The sun math reads
 * only the calendar date (getSunTimes evaluates at noon UT of that date),
 * so any instant within the same city-local day yields identical results —
 * noon is the safest anchor (never sits on a DST boundary; ±1 h of DST
 * drift on transition days stays mid-day).
 */
function dayAnchorMs(nowMs: number, timezone: string | undefined): number {
  const offsetMin = getZoneOffsetMinutes(timezone, new Date(nowMs));
  const local = new Date(nowMs + offsetMin * 60_000);
  return (
    Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), 12) -
    offsetMin * 60_000
  );
}

/**
 * Local sunrise/sunset for the selected city (see solar-times.ts for why
 * this is computed rather than read from the weather payload). The pair is
 * keyed on a city-local day anchor (kept current by a 15 s interval driving
 * the minute bucket) so a page left open rolls over at the location's local
 * midnight while identities stay stable for the rest of the day — keying on
 * the minute bucket handed consumers fresh objects every minute and
 * defeated memo() on the hero card and the hourly chart.
 */
export function useSunTimes(
  latitude?: number,
  longitude?: number,
  timezone?: string,
): UseSunTimesResult {
  const [minuteTick, setMinuteTick] = useState(minuteBucket);

  useEffect(() => {
    const id = setInterval(() => {
      const bucket = minuteBucket();
      setMinuteTick((prev) => (prev === bucket ? prev : bucket));
    }, 15_000);
    return () => clearInterval(id);
  }, []);

  const dayAnchor = useMemo(
    () => dayAnchorMs(minuteTick * 60_000, timezone),
    [minuteTick, timezone],
  );

  const todaySun = useMemo(
    () => computeSunTimes(latitude, longitude, timezone, 0, dayAnchor),
    [latitude, longitude, timezone, dayAnchor],
  );
  const tomorrowSun = useMemo(
    () => computeSunTimes(latitude, longitude, timezone, 1, dayAnchor),
    [latitude, longitude, timezone, dayAnchor],
  );

  return { todaySun, tomorrowSun };
}
