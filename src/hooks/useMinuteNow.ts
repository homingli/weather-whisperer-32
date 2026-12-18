import { useEffect, useState } from 'react';

const MINUTE_MS = 60_000;

/**
 * Wall-clock timestamp (`Date.now()`) that re-renders the consumer once per
 * minute, following the LocalClock tick spec:
 *
 * - The first tick is aligned to the next minute boundary, so minute-
 *   resolution output (HH:MM, "in 3h 12m") flips exactly when the wall
 *   clock does, not 0–59s after mount.
 * - Background tabs throttle timers, so on every wake (`visibilitychange`)
 *   the value refreshes immediately and the timer chain is torn down and
 *   rebuilt — re-aligned to the minute boundary instead of ticking a stale
 *   phase for up to a minute.
 *
 * Consumers keep their own render isolation: only the component calling
 * this hook re-renders per tick (LocalClock owns the clock display; the
 * sun-cycle strip owns its countdown), while memo'd parents bail out.
 */
export function useMinuteNow(): number {
  const [now, setNow] = useState(() => Date.now());
  const [wakeCount, setWakeCount] = useState(0);

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState !== 'visible') return;
      setNow(Date.now());
      setWakeCount((c) => c + 1);
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, []);

  useEffect(() => {
    let intervalId: ReturnType<typeof setInterval> | undefined;
    const initialDelay = Math.max(0, MINUTE_MS - (Date.now() % MINUTE_MS));
    const timeoutId = setTimeout(() => {
      setNow(Date.now());
      intervalId = setInterval(() => setNow(Date.now()), MINUTE_MS);
    }, initialDelay);
    return () => {
      if (timeoutId) clearTimeout(timeoutId);
      if (intervalId) clearInterval(intervalId);
    };
  }, [wakeCount]);

  return now;
}
