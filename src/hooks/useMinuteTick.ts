import { useSyncExternalStore } from 'react';

/**
 * Minute-quantized wall-clock tick, shared by everything that ages or
 * animates against "now" during render (theme day/night, the sun-cycle
 * strip, LocalClock, nowcast analysis age). The quantization is what makes
 * it render-safe: `Date.now()` in a component body is impure and every
 * consumer re-reads it on every render, but flooring to the minute gives
 * `getSnapshot` a value that stays stable within the interval React
 * requires, while the store change per minute re-renders subscribers with
 * fresh time. Consumers lose at most 60s of precision — invisible at the
 * scales these consumers display (hours-long sun cycles, 6h staleness
 * thresholds, an HH:MM clock).
 *
 * Tick spec, shared by every consumer so the clock and the sun strip flip
 * together:
 * - Ticks land on minute boundaries, so minute-resolution output (HH:MM,
 *   "in 3h 12m") flips exactly when the wall clock does, not 0–59s after
 *   the first consumer mounted.
 * - Background tabs throttle timers, so on every wake (`visibilitychange`)
 *   subscribers re-render at once and the timer chain is rebuilt —
 *   re-aligned to the minute boundary instead of ticking a stale phase for
 *   up to a minute.
 *
 * One module-level store means N consumers share a single timer chain
 * instead of each mounting its own, and the chain runs only while
 * something is subscribed.
 */
const MINUTE_MS = 60_000;

function minuteFloor(now: number): number {
  return Math.floor(now / MINUTE_MS) * MINUTE_MS;
}

const listeners = new Set<() => void>();
let stopChain: (() => void) | null = null;

function publish() {
  for (const listener of listeners) listener();
}

/**
 * One deadline loop for the whole store: each step waits for the next
 * minute boundary, notifies, then re-arms from the time it actually fired.
 * A tick delayed by a suspended or throttled tab therefore re-aligns on its
 * own instead of drifting off the boundary.
 */
function startChain(): () => void {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const tick = (target: number) => {
    timeoutId = setTimeout(
      () => {
        const now = Date.now();
        // Fired a hair before the boundary (wall clock slewed against the
        // monotonic timer): wait it out rather than notify on the same
        // minute, which would leave consumers a minute stale.
        if (now < target) {
          tick(target);
          return;
        }
        // Re-arm before notifying, so a listener that throws cannot stop
        // the chain. Next boundary strictly after `now` (one minute on when
        // equal).
        const next = target + (Math.floor((now - target) / MINUTE_MS) + 1) * MINUTE_MS;
        tick(next);
        publish();
      },
      Math.max(0, target - Date.now()),
    );
  };
  tick(minuteFloor(Date.now()) + MINUTE_MS);
  return () => {
    if (timeoutId !== undefined) clearTimeout(timeoutId);
  };
}

function onVisibilityChange() {
  if (document.visibilityState !== 'visible') return;
  publish();
  stopChain?.();
  stopChain = startChain();
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  if (listeners.size === 1) {
    document.addEventListener('visibilitychange', onVisibilityChange);
    stopChain = startChain();
  }
  return () => {
    listeners.delete(onChange);
    if (listeners.size === 0) {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      stopChain?.();
      stopChain = null;
    }
  };
}

function getSnapshot() {
  return minuteFloor(Date.now());
}

function getServerSnapshot() {
  return 0;
}

/** Current wall-clock as ms, quantized to the minute boundary. */
export function useMinuteTick(): number {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
