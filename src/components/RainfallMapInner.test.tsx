import { describe, it, expect, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { LanguageProvider } from '@/contexts/LanguageProvider';
import { ThemeProvider } from '@/contexts/ThemeProvider';
import { UnitsProvider } from '@/contexts/UnitsProvider';
import { act, render } from '@testing-library/react';
import RainfallMapInner from './RainfallMapInner';
import { TIMING } from '@/lib/constants';
import type { NowcastCacheRead } from '@/lib/nowcastCache';

// MapLibre needs WebGL; the query under test needs no map.
vi.mock('./MapLibreMap', () => ({ MapLibreMap: () => null }));

function renderInner(cachedAt: number) {
  const cached: NowcastCacheRead = {
    cachedAt,
    rows: [{ endTime: '2026-12-13 08:00', lat: 22.3, lon: 114.17, value: 1.5 }],
    updateTime: '2026-12-13 08:00',
    // No Last-Modified: the queryFn skips its HEAD probe and goes to the GET,
    // so one fetch call is the whole "stale on mount" signal.
    lastModified: 0,
  };
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ThemeProvider>
        <LanguageProvider>
          <UnitsProvider>
            <RainfallMapInner initialNowcast={cached} />
          </UnitsProvider>
        </LanguageProvider>
      </ThemeProvider>
    </QueryClientProvider>,
  );
}

const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });

describe('RainfallMapInner cached rows', () => {
  it('treats rows written inside the TTL as fresh: no fetch on mount', async () => {
    const fetchSpy = vi.fn(() => new Promise(() => {}));
    vi.stubGlobal('fetch', fetchSpy);

    renderInner(Date.now() - 1000);
    await settle();

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('refetches on mount when the rows are older than the TTL', async () => {
    // The inner can mount long after the shell read the cache (mount gate):
    // the rows must count as stale, not as freshly written at mount time.
    const fetchSpy = vi.fn(() => new Promise(() => {}));
    vi.stubGlobal('fetch', fetchSpy);

    renderInner(Date.now() - TIMING.NOWCAST_CACHE_TTL_MS - 1000);
    await settle();

    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });
});
