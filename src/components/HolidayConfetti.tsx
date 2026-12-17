import { memo, useEffect, useMemo, useState, useSyncExternalStore } from 'react';

/**
 * HolidayConfetti — the app's one easter egg visual: a short confetti
 * burst over the sky gradient. Each change of a nonzero `playKey` replays
 * the burst (Index sets it once on a real HK public holiday, and on every
 * c-c-f-f konami); the layer hides itself until the next key.
 * The layer is keyed by `playKey`, so a replay that lands mid-burst
 * remounts the particles and restarts the CSS animation instead of
 * no-oping against spans that already animated.
 *
 * Pure CSS: ~30 absolutely-positioned spans animated by the `confetti-fall`
 * keyframes in index.css, which live inside the prefers-reduced-motion
 * no-preference block. The component additionally skips mounting for
 * reduce users via matchMedia, and the layer carries motion-reduce:hidden —
 * three independent guards for the same user preference. aria-hidden +
 * pointer-events-none keep the overlay purely decorative.
 */
const PARTICLE_COUNT = 30;
const PLAY_MS = 6000;
const COLORS = ['#f43f5e', '#f59e0b', '#10b981', '#3b82f6', '#a855f7'];

// Reduced-motion preference as an external store (live subscription instead
// of an imperative matchMedia probe inside the effect — same guards, but the
// read happens outside render scope so the compiler can verify the component).
const REDUCE_QUERY = '(prefers-reduced-motion: reduce)';
function subscribeReducedMotion(onChange: () => void) {
  const mql = window.matchMedia(REDUCE_QUERY);
  mql.addEventListener('change', onChange);
  return () => mql.removeEventListener('change', onChange);
}
function getReducedMotion() {
  return window.matchMedia(REDUCE_QUERY).matches;
}
function getReducedMotionServer() {
  return false;
}

export const HolidayConfetti = memo(({ playKey }: HolidayConfettiProps) => {
  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotion,
    getReducedMotionServer,
  );
  // Burst window state, adjusted in render on `playKey` changes so a new key
  // shows the layer on the same commit without a setState-in-effect round
  // trip. `key` is the burst last armed — it must persist through the hide,
  // or the adjustment would re-arm the finished burst forever.
  const [burst, setBurst] = useState({ key: 0, visible: false });
  if (burst.key !== playKey) {
    setBurst({ key: playKey, visible: true });
  }

  // Each shown burst self-hides after PLAY_MS. The timer arms for whatever
  // key is shown; a mid-burst key change re-arms through the cleanup.
  useEffect(() => {
    if (!burst.visible || burst.key === 0 || reducedMotion) return;
    const id = window.setTimeout(
      () => setBurst((s) => ({ ...s, visible: false })),
      PLAY_MS,
    );
    return () => window.clearTimeout(id);
  }, [burst.visible, burst.key, reducedMotion]);

  // Deterministic "scatter": no re-render churn, stable in tests, and a
  // fresh burst looks the same each time — good enough for a decoration.
  const particles = useMemo(
    () =>
      Array.from({ length: PARTICLE_COUNT }, (_, i) => ({
        left: `${(i * 37 + 3) % 100}%`,
        delay: `${((i * 13) % 20) / 10}s`,
        duration: `${2.5 + ((i * 7) % 15) / 10}s`,
        color: COLORS[i % COLORS.length],
        width: 5 + (i % 3) * 2,
      })),
    [],
  );

  // The adjustment above guarantees burst.key === playKey at this point.
  if (!burst.visible || burst.key === 0 || reducedMotion) return null;

  return (
    <div
      key={playKey}
      className="pointer-events-none fixed inset-0 z-50 overflow-hidden motion-reduce:hidden"
      aria-hidden="true"
    >
      {particles.map((p, i) => (
        <span
          key={i}
          className="absolute block rounded-[1px]"
          style={{
            top: -12,
            left: p.left,
            width: p.width,
            height: p.width * 0.6,
            backgroundColor: p.color,
            animation: `confetti-fall ${p.duration} ease-in ${p.delay} both`,
          }}
        />
      ))}
    </div>
  );
});

HolidayConfetti.displayName = 'HolidayConfetti';

interface HolidayConfettiProps {
  /** Increment to (re)play the burst; 0 or unchanged keeps it hidden. */
  playKey: number;
}
