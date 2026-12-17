import { useSyncExternalStore } from 'react';

/**
 * Minute-quantized wall-clock tick, shared by everything that ages or
 * animates against "now" during render (theme day/night, sun-cycle strip,
 * nowcast analysis age). The quantization is what makes it render-safe:
 * `Date.now()` in a component body is impure and every consumer re-reads it
 * on every render, but flooring to the minute gives `getSnapshot` a value
 * that stays stable within the interval React requires, while the store
 * change per minute re-renders subscribers with fresh time. Consumers lose
 * at most 60s of precision — invisible at the scales these consumers
 * display (hours-long sun cycles, 6h staleness thresholds).
 *
 * One module-level store means N consumers share a single interval instead
 * of each mounting its own.
 */
const MINUTE_MS = 60_000;

function subscribe(onChange: () => void) {
  const id = setInterval(onChange, MINUTE_MS);
  return () => clearInterval(id);
}

function getSnapshot() {
  return Math.floor(Date.now() / MINUTE_MS);
}

function getServerSnapshot() {
  return 0;
}

/** Current wall-clock as ms, quantized to the minute boundary. */
export function useMinuteTick(): number {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot) * MINUTE_MS;
}
