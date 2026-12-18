import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { LanguageProvider } from '@/contexts/LanguageProvider';
import { render, screen, act } from '@testing-library/react';
import { SunCycleProgress } from './SunCycleProgress';

const renderStrip = () =>
  render(
    <LanguageProvider>
      <SunCycleProgress
        sunrise={new Date('2024-01-08T06:00:00Z')}
        sunset={new Date('2024-01-08T18:00:00Z')}
        nextSunrise={new Date('2024-01-09T06:00:00Z')}
        timezone="UTC"
      />
    </LanguageProvider>
  );

/**
 * The strip owns a per-minute countdown ("in 5h 58m") next to the HH:MM
 * LocalClock. Both must follow the same tick spec (docs/performance.md,
 * LocalClock.test.tsx): the strip re-renders exactly when the wall clock
 * rolls a minute, and a throttled background tab repaints on wake instead
 * of showing a stale value until the next (stale-phase) tick.
 */
describe('SunCycleProgress minute tick', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // Mount mid-minute (:01 past) — a mount-phase ticker would first fire
    // at 12:02:01; a wall-clock-aligned ticker fires at 12:02:00.
    vi.setSystemTime(new Date('2024-01-08T12:01:01Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('re-renders at the wall-clock minute boundary, not on mount phase', () => {
    renderStrip();
    const strip = screen.getByTestId('sun-progress');
    const marker = strip.querySelector('span[style*="left"]') as HTMLElement;
    const before = marker.style.left;

    // Advance exactly to the boundary. The marker position is continuous in
    // `now`, so any re-render moves it; a mount-phase ticker sits idle here.
    // (The countdown text is floor-based and can hold across a boundary —
    // 18:00 − 12:02:00 is exactly 358 min — so the marker is the signal.)
    act(() => {
      vi.advanceTimersByTime(59_000);
    });
    expect(marker.style.left).not.toBe(before);
  });

  it('re-syncs the countdown when the tab becomes visible again', () => {
    renderStrip();
    const strip = screen.getByTestId('sun-progress');
    expect(strip).toHaveTextContent('in 5h 58m');

    // First aligned tick (12:02:00) — remaining is exactly 5h 58m, so the
    // floor keeps the same text while the marker moves underneath.
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(strip).toHaveTextContent('in 5h 58m');

    // ~3h pass hidden with throttled timers; waking must repaint at once.
    act(() => {
      vi.setSystemTime(new Date('2024-01-08T15:05:30Z'));
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(strip).toHaveTextContent('in 2h 54m');

    // The rebuilt chain re-aligns to real boundaries: ticks at 15:06:00
    // (174 min left, text unchanged) and 15:07:00 (173 → flips).
    act(() => {
      vi.advanceTimersByTime(90_000);
    });
    expect(strip).toHaveTextContent('in 2h 53m');
  });
});
