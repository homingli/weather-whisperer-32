import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useSunTimes } from '@/hooks/useSunTimes';

// Identity-stability contract: the returned pair must keep referential
// identity across minute ticks (the Index tree re-renders every minute and
// memo() on the hero card / hourly chart relies on stable identities) and
// only roll when the computed values change — city-local midnight or a
// city/timezone change. A per-minute identity used to force a full Recharts
// reconciliation every minute for identical output.

interface HookProps {
  latitude?: number;
  longitude?: number;
  timezone?: string;
}

const HK: HookProps = { latitude: 22.3193, longitude: 114.1694, timezone: 'Asia/Hong_Kong' };
const TOKYO: HookProps = { latitude: 35.6762, longitude: 139.6503, timezone: 'Asia/Tokyo' };

describe('useSunTimes', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // 2024-01-08 12:00 UTC = Jan 8, 20:00 HKT — well inside the local day.
    vi.setSystemTime(new Date('2024-01-08T12:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('computes sun times for the city-local day', () => {
    const { result } = renderHook((props: HookProps) => useSunTimes(props.latitude, props.longitude, props.timezone), {
      initialProps: HK,
    });
    const { sunrise, sunset } = result.current.todaySun;
    expect(sunrise).not.toBeNull();
    expect(sunset).not.toBeNull();
    expect(sunrise!.getTime()).toBeLessThan(sunset!.getTime());
    // Both events sit within the city-local calendar day (Jan 8 HKT).
    expect(sunrise!.getTime()).toBeGreaterThan(new Date('2024-01-08T00:00:00+08:00').getTime() - 1);
    expect(sunset!.getTime()).toBeLessThan(new Date('2024-01-09T00:00:00+08:00').getTime() + 1);
  });

  it('keeps identity stable across minute ticks', () => {
    const { result } = renderHook((props: HookProps) => useSunTimes(props.latitude, props.longitude, props.timezone), {
      initialProps: HK,
    });
    const firstToday = result.current.todaySun;
    const firstTomorrow = result.current.tomorrowSun;

    // 5 × 15 s interval fires — crosses at least one minute boundary, well
    // short of midnight. The bucket advances; the pair must not.
    act(() => {
      vi.advanceTimersByTime(75_000);
    });

    expect(result.current.todaySun).toBe(firstToday);
    expect(result.current.tomorrowSun).toBe(firstTomorrow);
  });

  it('rolls identity at the city-local midnight', () => {
    const { result } = renderHook((props: HookProps) => useSunTimes(props.latitude, props.longitude, props.timezone), {
      initialProps: HK,
    });
    const firstToday = result.current.todaySun;
    const firstSunrise = firstToday.sunrise!.getTime();

    // 12:00 UTC → 16:05 UTC. HKT midnight (Jan 8 16:00 UTC) is crossed:
    // "today" flips to Jan 9 HKT, so identity AND values must roll.
    act(() => {
      vi.advanceTimersByTime(4 * 3_600_000 + 5 * 60_000);
    });

    expect(result.current.todaySun).not.toBe(firstToday);
    expect(result.current.todaySun.sunrise!.getTime()).toBeGreaterThan(firstSunrise);
  });

  it('rolls identity when the city changes', () => {
    const { result, rerender } = renderHook(
      (props: HookProps) => useSunTimes(props.latitude, props.longitude, props.timezone),
      { initialProps: HK },
    );
    const firstToday = result.current.todaySun;

    rerender(TOKYO);

    expect(result.current.todaySun).not.toBe(firstToday);
    expect(result.current.todaySun.sunrise).not.toBeNull();
  });

  it('returns null sun times without a city', () => {
    const { result } = renderHook((props: HookProps) => useSunTimes(props.latitude, props.longitude, props.timezone), {
      initialProps: { latitude: undefined, longitude: undefined, timezone: HK.timezone },
    });
    expect(result.current.todaySun.sunrise).toBeNull();
    expect(result.current.todaySun.sunset).toBeNull();
    expect(result.current.tomorrowSun.sunrise).toBeNull();
  });

  it('still computes without a timezone (device-offset fallback)', () => {
    const { result } = renderHook((props: HookProps) => useSunTimes(props.latitude, props.longitude, props.timezone), {
      initialProps: { latitude: HK.latitude, longitude: HK.longitude, timezone: undefined },
    });
    expect(result.current.todaySun.sunrise).not.toBeNull();
  });
});
