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
// subscription so it can change under a mounted provider. It only decides
// the theme while nothing is resolved yet (a first-ever visit before any
// sun decision) — the same order the pre-paint script in index.html uses.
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

// Last theme the provider resolved, as the pre-paint script in index.html
// read it. Null on a first-ever visit (nothing persisted yet).
function readResolvedTheme(): ResolvedTheme | null {
  const stored = localStorage.getItem(STORAGE_KEYS.THEME_RESOLVED);
  return stored === 'dark' || stored === 'light' ? stored : null;
}

// Pure theme resolution, hoisted out of render so every input is explicit:
// explicit mode wins; auto mode reads day/night from the location's sun
// times. With no sun decision — no city selected yet, or polar day/night
// where sun times don't exist — it keeps `lastResolved`, the theme already
// on screen, so a render cannot undo what the pre-paint script painted. The
// system preference only decides when there is none.
// `nowMs` comes from useMinuteTick so an open page re-evaluates as the clock
// crosses sunrise/sunset without any timer churn in the provider itself.
function computeResolvedTheme(
  mode: ThemeMode,
  sunLocation: SunLocation | null,
  nowMs: number,
  lastResolved: ResolvedTheme | null,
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
  return lastResolved ?? (prefersDark ? 'dark' : 'light');
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = usePersistedEnum(STORAGE_KEYS.THEME_MODE, VALID_MODES, 'auto');

  // Location for auto-mode day/night evaluation. Pushed by Index whenever the
  // selected city or the payload timezone changes; null before any city is set.
  const [sunLocation, setSunLocationState] = useState<SunLocation | null>(null);

  const setSunLocation = useCallback((location: SunLocation | null) => {
    setSunLocationState(location);
  }, []);

  // Seeded from the same value the pre-paint script in index.html already
  // painted, so the mount render cannot flip the theme. Mirrors the script —
  // keep both in step.
  const [lastResolved, setLastResolved] = useState<ResolvedTheme | null>(() => readResolvedTheme());

  const prefersDark = useSyncExternalStore(subscribePrefersDark, getPrefersDark, getPrefersDarkServer);
  const nowMs = useMinuteTick();

  // Derived during render — the old shape (state + effects that re-synced a
  // ref and called setState synchronously on every location/mode change) is
  // exactly the shape the React compiler rejects. The minute tick re-runs
  // this computation per minute in auto mode; the string result keeps the
  // context value referentially stable between actual theme flips, so
  // consumers bail out of the tick re-renders.
  const resolvedTheme = useMemo(
    () => computeResolvedTheme(mode, sunLocation, nowMs, lastResolved, prefersDark),
    [mode, sunLocation, nowMs, lastResolved, prefersDark],
  );

  // Render-phase adjustment (the compiler's sanctioned alternative to a
  // setState-in-effect pair): once the sun or an explicit mode has decided,
  // that decision becomes the no-sun fallback for later renders — a city
  // cleared, a polar location, a switch back to auto. The guard compares
  // against the state itself, so it settles after one re-render.
  if (lastResolved !== resolvedTheme) {
    setLastResolved(resolvedTheme);
  }

  // Apply theme to document
  useEffect(() => {
    document.documentElement.classList.toggle('dark', resolvedTheme === 'dark');
    // Persist for the next cold start: the pre-paint script in index.html
    // reads it to paint the right background before React runs.
    try {
      localStorage.setItem(STORAGE_KEYS.THEME_RESOLVED, resolvedTheme);
    } catch {
      // Storage disabled — the next start falls back to the system preference.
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
