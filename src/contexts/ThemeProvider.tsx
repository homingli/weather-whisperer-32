import { useCallback, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { STORAGE_KEYS } from '@/lib/constants';
import { useMinuteTick } from '@/hooks/useMinuteTick';
import { usePersistedEnum } from '@/hooks/usePersistedEnum';
import { getSunTimes, getZoneOffsetMinutes } from '@/lib/solar-times';
import { ThemeContext, type ThemeMode, type ResolvedTheme, type SunLocation } from './ThemeContext';

const VALID_MODES: ReadonlySet<ThemeMode> = new Set<ThemeMode>(['auto', 'light', 'dark']);

// System dark preference as an external store: read in render via
// useSyncExternalStore instead of a matchMedia call inside the theme
// computation (which would be an impure render read), with a live
// subscription so the fallback tracks OS switches without a poll.
const PREFERS_DARK_QUERY = '(prefers-color-scheme: dark)';
function subscribePrefersDark(onChange: () => void) {
  const mql = window.matchMedia(PREFERS_DARK_QUERY);
  mql.addEventListener('change', onChange);
  return () => mql.removeEventListener('change', onChange);
}
function getPrefersDark() {
  return window.matchMedia(PREFERS_DARK_QUERY).matches;
}
function getPrefersDarkServer() {
  return false;
}

// Pure theme resolution, hoisted out of render so every input is explicit:
// explicit mode wins; auto mode reads day/night from the location's sun
// times and falls back to the system preference when no city is selected
// (or the location sits in polar day/night, where sun times don't exist).
// `nowMs` comes from useMinuteTick so an open page re-evaluates as the clock
// crosses sunrise/sunset without any timer churn in the provider itself.
function computeResolvedTheme(
  mode: ThemeMode,
  sunLocation: SunLocation | null,
  nowMs: number,
  prefersDark: boolean,
): ResolvedTheme {
  if (mode === 'light') return 'light';
  if (mode === 'dark') return 'dark';

  if (sunLocation) {
    const now = new Date(nowMs);
    const tzOffset = getZoneOffsetMinutes(sunLocation.timezone, now);
    const { sunrise, sunset } = getSunTimes(sunLocation.latitude, sunLocation.longitude, now, tzOffset);
    if (sunrise && sunset) {
      const isDay = now.getTime() >= sunrise.getTime() && now.getTime() < sunset.getTime();
      return isDay ? 'light' : 'dark';
    }
  }
  return prefersDark ? 'dark' : 'light';
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = usePersistedEnum(STORAGE_KEYS.THEME_MODE, VALID_MODES, 'auto');

  // Location for auto-mode day/night evaluation. Pushed by Index whenever the
  // selected city or the payload timezone changes; null before any city is set.
  const [sunLocation, setSunLocationState] = useState<SunLocation | null>(null);

  const setSunLocation = useCallback((location: SunLocation | null) => {
    setSunLocationState(location);
  }, []);

  const prefersDark = useSyncExternalStore(subscribePrefersDark, getPrefersDark, getPrefersDarkServer);
  const nowMs = useMinuteTick();

  // Derived during render — the old shape (state + effects that re-synced a
  // ref and called setState synchronously on every location/mode change) is
  // exactly the shape the React compiler rejects. The minute tick re-runs
  // this computation per minute in auto mode; the string result keeps the
  // context value referentially stable between actual theme flips, so
  // consumers bail out of the tick re-renders.
  const resolvedTheme = useMemo(
    () => computeResolvedTheme(mode, sunLocation, nowMs, prefersDark),
    [mode, sunLocation, nowMs, prefersDark],
  );

  // Apply theme to document
  useEffect(() => {
    const root = document.documentElement;
    if (resolvedTheme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [resolvedTheme]);

  const value = useMemo(() => ({
    mode, setMode, resolvedTheme, setSunLocation
  }), [mode, setMode, resolvedTheme, setSunLocation]);

  return (
    <ThemeContext.Provider value={value}>
      {children}
    </ThemeContext.Provider>
  );
}
