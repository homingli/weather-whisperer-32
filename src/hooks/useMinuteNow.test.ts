import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useMinuteNow } from './useMinuteNow';

/**
 * Shared minute-tick spec (docs/performance.md): minute-aligned first tick,
 * immediate re-sync when a throttled background tab wakes. LocalClock and
 * the sun-cycle strip both consume this hook — their component-level
 * behavior is pinned in LocalClock.test.tsx and
 * SunCycleProgress.test.tsx.
 */
describe('useMinuteNow', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // Mount mid-minute (:30) so mount-phase ticking is distinguishable from
    // wall-clock-aligned ticking.
    vi.setSystemTime(new Date(Date.UTC(2024, 0, 8, 12, 0, 30)));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('starts at the current wall-clock time', () => {
    const { result } = renderHook(() => useMinuteNow());
    expect(result.current).toBe(Date.UTC(2024, 0, 8, 12, 0, 30));
  });

  it('does not update mid-minute, flips exactly at the minute boundary', () => {
    const { result } = renderHook(() => useMinuteNow());

    // 29s to the boundary: no tick yet.
    act(() => {
      vi.advanceTimersByTime(29_000);
    });
    expect(result.current).toBe(Date.UTC(2024, 0, 8, 12, 0, 30));

    // Boundary (12:01:00): the first aligned tick fires.
    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    expect(result.current).toBe(Date.UTC(2024, 0, 8, 12, 1, 0));
  });

  it('re-syncs immediately on visibilitychange and re-aligns the chain', () => {
    const { result } = renderHook(() => {
      const now = useMinuteNow();
      return now;
    });

    act(() => {
      vi.advanceTimersByTime(60_000); // 12:01:30 — mid-phase tick
    });

    // 3h pass while hidden (timers throttled); wake must repaint at once.
    act(() => {
      vi.setSystemTime(new Date(Date.UTC(2024, 0, 8, 15, 5, 30)));
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(result.current).toBe(Date.UTC(2024, 0, 8, 15, 5, 30));

    // The rebuilt chain re-aligns: next tick at the boundary (15:06:00),
    // 30s later, not on the pre-sleep phase.
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(result.current).toBe(Date.UTC(2024, 0, 8, 15, 6, 0));
  });

  it('ignores visibilitychange while hidden, repaints on visible', () => {
    // jsdom keeps visibilityState 'visible' forever; stub the hidden phase.
    Object.defineProperty(document, 'visibilityState', {
      value: 'hidden', configurable: true,
    });

    const { result } = renderHook(() => useMinuteNow());

    act(() => {
      vi.setSystemTime(new Date(Date.UTC(2024, 0, 8, 15, 5, 30)));
      document.dispatchEvent(new Event('visibilitychange'));
    });
    // Hidden → no repaint, no chain rebuild (the wake happens on the
    // visible transition only).
    expect(result.current).toBe(Date.UTC(2024, 0, 8, 12, 0, 30));

    // Back to visible: the wake repaints immediately.
    Object.defineProperty(document, 'visibilityState', {
      value: 'visible', configurable: true,
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(result.current).toBe(Date.UTC(2024, 0, 8, 15, 5, 30));
  });
});
