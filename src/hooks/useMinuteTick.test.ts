import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useMinuteTick } from './useMinuteTick';

/**
 * Shared minute-tick spec (docs/performance.md): ticks on minute boundaries,
 * immediate re-sync when a throttled background tab wakes, and one timer
 * chain for every consumer. LocalClock and the sun-cycle strip both read
 * this store — their component-level behavior is pinned in
 * LocalClock.test.tsx and SunCycleProgress.test.tsx.
 */
describe('useMinuteTick', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // Mount mid-minute (:30) so mount-phase ticking is distinguishable from
    // wall-clock-aligned ticking.
    vi.setSystemTime(new Date(Date.UTC(2024, 0, 8, 12, 0, 30)));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('reads the current minute, quantized to its boundary', () => {
    const { result } = renderHook(() => useMinuteTick());
    expect(result.current).toBe(Date.UTC(2024, 0, 8, 12, 0, 0));
  });

  it('does not update mid-minute, flips exactly at the minute boundary', () => {
    const { result } = renderHook(() => useMinuteTick());

    // 29s to the boundary: no tick yet.
    act(() => {
      vi.advanceTimersByTime(29_000);
    });
    expect(result.current).toBe(Date.UTC(2024, 0, 8, 12, 0, 0));

    // Boundary (12:01:00): the first aligned tick fires.
    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    expect(result.current).toBe(Date.UTC(2024, 0, 8, 12, 1, 0));
  });

  it('re-syncs immediately on visibilitychange and re-aligns the chain', () => {
    const { result } = renderHook(() => useMinuteTick());

    act(() => {
      vi.advanceTimersByTime(60_000); // 12:01:30 — one boundary tick in
    });
    expect(result.current).toBe(Date.UTC(2024, 0, 8, 12, 1, 0));

    // 3h pass while hidden (timers throttled); wake must repaint at once.
    act(() => {
      vi.setSystemTime(new Date(Date.UTC(2024, 0, 8, 15, 5, 30)));
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(result.current).toBe(Date.UTC(2024, 0, 8, 15, 5, 0));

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

    const { result } = renderHook(() => useMinuteTick());

    act(() => {
      vi.setSystemTime(new Date(Date.UTC(2024, 0, 8, 15, 5, 30)));
      document.dispatchEvent(new Event('visibilitychange'));
    });
    // Hidden → no repaint, no chain rebuild (the wake happens on the
    // visible transition only).
    expect(result.current).toBe(Date.UTC(2024, 0, 8, 12, 0, 0));

    // Back to visible: the wake repaints immediately.
    Object.defineProperty(document, 'visibilityState', {
      value: 'visible', configurable: true,
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(result.current).toBe(Date.UTC(2024, 0, 8, 15, 5, 0));
  });

  it('runs one timer chain for every consumer and stops it on the last unsubscribe', () => {
    const first = renderHook(() => useMinuteTick());
    const second = renderHook(() => useMinuteTick());
    expect(vi.getTimerCount()).toBe(1);

    first.unmount();
    expect(vi.getTimerCount()).toBe(1);

    // Still ticking for the remaining consumer.
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(second.result.current).toBe(Date.UTC(2024, 0, 8, 12, 1, 0));

    second.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
