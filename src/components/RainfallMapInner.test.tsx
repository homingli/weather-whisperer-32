// Two suites share this file:
//
// 1. "cached rows" — the localStorage snapshot must count as fresh by its
//    cache write time, not by mount time: the inner can mount long after
//    the shell read the cache (mount gate), and a start-up snapshot must
//    not pose as freshly written.
//
// 2. "freshness gate" — the queryFn's HEAD probe carries a one-off param
//    (no HTTP cache can answer it with a stale Last-Modified), a
//    probe-confirmed change or probe failure busts browser + edge caches
//    on the download GET, a probe-confirmed unchanged file skips the
//    download entirely (HML-43), and an ambient cold start (no previous
//    data) uses the plain URL so the CDN's HKO shielding stays intact.
//
// MapLibreMap is stubbed (jsdom has no WebGL canvas); the assertions are on
// the fetch calls the queryFn makes, not on painted tiles. The stub exposes
// the rainfall FeatureCollection length it was handed so the "arrival →
// display" suite can verify the grid actually reaches the map layer, plus a
// click affordance for the tap-to-inspect suite: clicking the stub taps the
// (22.300, 114.200) cell of the wet fixtures, the inner button taps far
// outside any fixture grid's domain.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { LanguageProvider } from '@/contexts/LanguageProvider';
import { ThemeProvider } from '@/contexts/ThemeProvider';
import { UnitsProvider } from '@/contexts/UnitsProvider';
import { act, fireEvent, render } from '@testing-library/react';
import RainfallMapInner from './RainfallMapInner';
import { TIMING } from '@/lib/constants';
import { readNowcastCache, type NowcastCacheRead } from '@/lib/nowcastCache';
import { parseRainfallCSVText, buildRainGrid, type RainGrid } from '@/lib/rainfallGrid';

vi.mock('./MapLibreMap', () => ({
  MapLibreMap: ({
    rainfall,
    onMapClick,
    inspectMarker,
    inspectCallout,
  }: {
    rainfall?: { features?: unknown[] };
    onMapClick?: (lng: number, lat: number) => void;
    inspectMarker?: [number, number];
    inspectCallout?: ReactNode;
  }) => (
    <div
      data-testid="maplibre-stub"
      data-rainfall-count={rainfall?.features?.length ?? -1}
      onClick={() => onMapClick?.(114.2, 22.3)}
    >
      {/* The tap-to-inspect position indicator: present only while an
          inspection with an honest readout is open, [lng, lat] ordered
          exactly as the real MapLibreMap receives it. */}
      {inspectMarker && (
        <span
          data-testid="inspect-marker"
          data-lat={inspectMarker[1]}
          data-lng={inspectMarker[0]}
        />
      )}
      {/* Mirror of MapLibreMap's native click-stopper on the popup content:
          a tap on the readout must not land on the map as a new inspect. */}
      <div onClick={(e) => e.stopPropagation()}>{inspectCallout}</div>
      <button
        type="button"
        data-testid="map-tap-far"
        onClick={(e) => {
          e.stopPropagation();
          // Vancouver — outside the PRD coverage box entirely, so no honest
          // cell exists to describe and the chip must stay closed.
          onMapClick?.(-123.12, 49.28);
        }}
      />
      <button
        type="button"
        data-testid="map-tap-dry-prd"
        onClick={(e) => {
          e.stopPropagation();
          // (113.5, 22.9): misses the wet lattice on both axes but sits
          // inside the published PRD box — HKO-published dry.
          onMapClick?.(113.5, 22.9);
        }}
      />
    </div>
  ),
}));

// --- cached-rows fixtures -------------------------------------------------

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

// --- freshness-gate fixtures ----------------------------------------------

const HEADER = 'UpdateTime,EndTime,Latitude,Longitude,Value_mm';

/** Small valid payload: 1 step, 2 wet cells → buildRainGrid succeeds. */
function wetCsv(updateTimeField = '202609171530', endTime = '202609171600'): string {
  return [
    HEADER,
    `${updateTimeField},${endTime},22.300,114.200,1.50`,
    `${updateTimeField},${endTime},22.318,114.220,2.00`,
  ].join('\n');
}

function gridFrom(csv: string): RainGrid {
  const grid = buildRainGrid(parseRainfallCSVText(csv).rows);
  if (!grid) throw new Error('fixture CSV must build a grid');
  return grid;
}

// Valid stamp, zero rain everywhere: the shape HKO publishes on a dry day.
const DRY_CSV = [
  HEADER,
  '202609171730,202609171800,22.300,114.200,0.00',
  '202609171730,202609171800,22.318,114.220,0.00',
].join('\n');

// Rain, but every cell under the 0.2 mm trace floor (rainfallBands
// MIN_OVERLAY_MM): the grid builds, the map layer receives nothing.
const TRACE_CSV = [
  HEADER,
  '202609171730,202609171800,22.300,114.200,0.10',
  '202609171730,202609171800,22.318,114.220,0.15',
].join('\n');

// Garbage body (captive portal, truncated file): no valid update time.
const MALFORMED_CSV = '<html>captive portal</html>';

// HKO Last-Modified headers; the gate compares parsed timestamps.
const LM_OLD_HEADER = 'Wed, 16 Sep 2026 08:00:00 GMT';
const LM_OLD = Date.parse(LM_OLD_HEADER);
const LM_NEW_HEADER = 'Thu, 17 Sep 2026 08:00:00 GMT';

/** Prev query result seeded 16 min ago — past the 15-min staleTime so the
 *  mount refetch (and its freshness gate) actually runs. */
function seedPrev(queryClient: QueryClient) {
  queryClient.setQueryData(
    ['hkoGriddedRainfallNowcast'],
    { grid: gridFrom(wetCsv()), updateTime: '2026-09-17 15:30', lastModified: LM_OLD },
    { updatedAt: Date.now() - 16 * 60 * 1000 },
  );
}

// --- suites ----------------------------------------------------------------

describe('RainfallMapInner cached rows', () => {
  it('treats rows written inside the TTL as fresh: no fetch on mount', async () => {
    const fetchSpy = vi.fn(() => new Promise(() => {}));
    vi.stubGlobal('fetch', fetchSpy);

    renderInner(Date.now() - 1000);
    await settle();

    expect(fetchSpy).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('refetches on mount when the rows are older than the TTL', async () => {
    // The inner can mount long after the shell read the cache (mount gate):
    // the rows must count as stale, not as freshly written at mount time.
    const fetchSpy = vi.fn(() => new Promise(() => {}));
    vi.stubGlobal('fetch', fetchSpy);

    renderInner(Date.now() - TIMING.NOWCAST_CACHE_TTL_MS - 1000);
    await settle();

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });
});

describe('RainfallMapInner freshness gate', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  const realFetch = globalThis.fetch;

  beforeEach(() => {
    fetchMock = vi.fn(async (_url: string | URL, init?: RequestInit) => {
      if (init?.method === 'HEAD') {
        throw new Error('HEAD response not configured for this test');
      }
      return new Response(wetCsv('202609171730'), {
        status: 200,
        headers: { 'Last-Modified': LM_NEW_HEADER, 'Content-Type': 'text/csv' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    globalThis.fetch = realFetch;
  });

  function renderMap(queryClient: QueryClient) {
    return render(
      <ThemeProvider>
        <LanguageProvider>
          <QueryClientProvider client={queryClient}>
            <RainfallMapInner initialNowcast={null} />
          </QueryClientProvider>
        </LanguageProvider>
      </ThemeProvider>,
    );
  }

  it('probe sees a changed file → GET carries the bust param and adopts the new body', async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    seedPrev(queryClient);
    fetchMock.mockImplementation(async (_url, init?: RequestInit) => {
      if (init?.method === 'HEAD') {
        return new Response(null, { status: 200, headers: { 'Last-Modified': LM_NEW_HEADER } });
      }
      return new Response(wetCsv('202609171730'), {
        status: 200,
        headers: { 'Last-Modified': LM_NEW_HEADER, 'Content-Type': 'text/csv' },
      });
    });

    renderMap(queryClient);

    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    const [headUrl, headInit] = fetchMock.mock.calls[0];
    const [getUrl] = fetchMock.mock.calls[1];
    expect(headInit?.method).toBe('HEAD');
    expect(String(headUrl)).toContain('probe=');
    // The probe proved the file changed: the download must be a cache miss.
    expect(String(getUrl)).toContain('bust=');
    // The new body settles into the query.
    await vi.waitFor(() =>
      expect(queryClient.getQueryData(['hkoGriddedRainfallNowcast'])).toMatchObject({
        updateTime: '2026-09-17 17:30',
      }),
    );
  });

  it('probe confirms unchanged → no download at all', async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    seedPrev(queryClient);
    fetchMock.mockImplementation(async (_url, init?: RequestInit) => {
      if (init?.method === 'HEAD') {
        return new Response(null, { status: 200, headers: { 'Last-Modified': LM_OLD_HEADER } });
      }
      throw new Error('GET must not run when the probe says unchanged');
    });

    renderMap(queryClient);

    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    await new Promise((resolve) => setTimeout(resolve, 25));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [headUrl, headInit] = fetchMock.mock.calls[0];
    expect(headInit?.method).toBe('HEAD');
    expect(String(headUrl)).toContain('probe=');
    expect(queryClient.getQueryData(['hkoGriddedRainfallNowcast'])).toMatchObject({
      lastModified: LM_OLD,
    });
  });

  it('probe fails (HEAD outage) → GET still busts instead of trusting caches', async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    seedPrev(queryClient);
    fetchMock.mockImplementation(async (_url, init?: RequestInit) => {
      if (init?.method === 'HEAD') {
        return new Response(null, { status: 503 });
      }
      return new Response(wetCsv('202609171730'), {
        status: 200,
        headers: { 'Last-Modified': LM_NEW_HEADER, 'Content-Type': 'text/csv' },
      });
    });

    renderMap(queryClient);

    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    const [headUrl, headInit] = fetchMock.mock.calls[0];
    const [getUrl] = fetchMock.mock.calls[1];
    expect(headInit?.method).toBe('HEAD');
    expect(String(headUrl)).toContain('probe=');
    // Freshness unknown → no cached copy may be trusted.
    expect(String(getUrl)).toContain('bust=');
  });

  it('cold start (no previous data) → plain GET, no probe, no bust', async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    renderMap(queryClient);

    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [firstUrl, firstInit] = fetchMock.mock.calls[0];
    expect(firstInit?.method).toBeUndefined(); // default GET
    expect(String(firstUrl)).not.toContain('probe=');
    expect(String(firstUrl)).not.toContain('bust=');
  });
});

// The wiring suite: a fetched payload must actually reach the map layer.
// Each stage is unit-tested elsewhere (rainfallGrid, rainfallGeoJson), but
// nothing else pins the chain fetch → parse → grid → GeoJSON → MapLibreMap
// prop — the exact seam a refactor could silently break. Asserts on the
// rain-grid test affordance and the MapLibreMap stub's rainfall count.
describe('RainfallMapInner arrival → display', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  const realFetch = globalThis.fetch;

  function serve(body: string) {
    fetchMock = vi.fn(async (_url: string | URL, init?: RequestInit) => {
      if (init?.method === 'HEAD') {
        throw new Error('HEAD not expected in these tests (no previous data)');
      }
      return new Response(body, {
        status: 200,
        headers: { 'Last-Modified': LM_NEW_HEADER, 'Content-Type': 'text/csv' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);
  }

  afterEach(() => {
    vi.unstubAllGlobals();
    globalThis.fetch = realFetch;
  });

  function renderMap(queryClient: QueryClient) {
    return render(
      <ThemeProvider>
        <LanguageProvider>
          <QueryClientProvider client={queryClient}>
            <RainfallMapInner initialNowcast={null} />
          </QueryClientProvider>
        </LanguageProvider>
      </ThemeProvider>,
    );
  }

  it('wet payload → grid shape + drawable cells reach the map layer, no chip', async () => {
    serve(wetCsv('202609171730'));
    const { getByTestId, queryByTestId, queryByText } = renderMap(new QueryClient());

    // Grid shape flowing into the canvas layer (hidden test affordance).
    await vi.waitFor(() => {
      expect(getByTestId('rain-grid')).toHaveAttribute('data-rows', '2');
    });
    expect(getByTestId('rain-grid')).toHaveAttribute('data-cols', '2');
    expect(getByTestId('rain-grid')).toHaveAttribute('data-step-count', '1');
    // Both wet cells clear the 0.2 mm floor → both reach the map layer.
    expect(getByTestId('maplibre-stub')).toHaveAttribute('data-rainfall-count', '2');
    // Raining → the no-rain chip must not appear.
    expect(queryByTestId('no-rain-chip')).not.toBeInTheDocument();
    // Success is not an error: no failure overlay.
    expect(queryByText('Failed to load data')).not.toBeInTheDocument();
  });

  it('dry payload (all zero) → resolves as data, no-rain chip, no error overlay', async () => {
    serve(DRY_CSV);
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { getByTestId, queryByTestId, queryByText } = renderMap(queryClient);

    await vi.waitFor(() => {
      // The query settles with a null grid instead of erroring.
      const data = queryClient.getQueryData(['hkoGriddedRainfallNowcast']) as
        { grid: unknown; updateTime: string } | undefined;
      expect(data?.grid).toBeNull();
      expect(data?.updateTime).toBe('2026-09-17 17:30');
    });
    // Dry: no grid → no test affordance, no features into the map layer.
    expect(queryByTestId('rain-grid')).not.toBeInTheDocument();
    expect(getByTestId('maplibre-stub')).toHaveAttribute('data-rainfall-count', '-1');
    // The whole point: "no rain" reads as an answer, not as a failure.
    expect(getByTestId('no-rain-chip')).toHaveTextContent('No rain detected right now');
    expect(queryByText('Failed to load data')).not.toBeInTheDocument();
  });

  it('trace-only payload (< 0.2 mm everywhere) → grid exists, empty layer, trace chip', async () => {
    serve(TRACE_CSV);
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { getByTestId, queryByText } = renderMap(queryClient);

    await vi.waitFor(() => {
      // Cells exist (0.10 / 0.15 > 0) so the grid and timeline build…
      expect(getByTestId('rain-grid')).toHaveAttribute('data-step-count', '1');
    });
    // …but every cell sits under the trace floor, so the FeatureCollection
    // handed to the map layer is empty and the chip explains the blank map.
    expect(getByTestId('maplibre-stub')).toHaveAttribute('data-rainfall-count', '0');
    expect(getByTestId('no-rain-chip')).toHaveTextContent(
      'Only trace rain (< 0.2 mm) — too light to show',
    );
    expect(queryByText('Failed to load data')).not.toBeInTheDocument();
  });

  it('malformed payload (no update time) → error overlay, not a no-rain chip', async () => {
    serve(MALFORMED_CSV);
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { findByText, queryByTestId } = renderMap(queryClient);

    // Garbage is still a failure: the overlay is the honest state here.
    // The component's own retry: 1 overrides the client default, so the
    // overlay lands only after the 1s retry delay — wait past it.
    expect(await findByText('Failed to load data', {}, { timeout: 3000 })).toBeInTheDocument();
    expect(queryByTestId('no-rain-chip')).not.toBeInTheDocument();
    expect(queryByTestId('rain-grid')).not.toBeInTheDocument();
    expect(queryClient.getQueryData(['hkoGriddedRainfallNowcast'])).toBeUndefined();
  });
});

// ── Crop-first mobile slide ─────────────────────────────────────────────────
//
// cropFirst renders the KB-sized district crop — the same React Query entry
// the rain-start banner auto-loads (nowcastLocal.ts) — as the default view,
// and parks the ~sparse full-domain download behind the "Whole region" chip
// (or a crop fetch failure). Fixtures route by URL shape: the crop carries
// lat=/lon=, the full domain carries mode=full.

/** Distinct cell count from the crop fixture's 2: the scope swap is only
 *  observable if the full-domain body lands as a different rainfall count. */
const FULL_CSV = [
  HEADER,
  '202609171730,202609171800,22.300,114.200,1.00',
  '202609171730,202609171800,22.318,114.220,2.00',
  '202609171730,202609171800,22.336,114.240,3.00',
].join('\n');

function renderCropFirst(queryClient: QueryClient) {
  return render(
    <ThemeProvider>
      <LanguageProvider>
        <QueryClientProvider client={queryClient}>
          <RainfallMapInner
            initialNowcast={null}
            cropFirst
            userLocation={{ latitude: 22.3, longitude: 114.2 }}
          />
        </QueryClientProvider>
      </LanguageProvider>
    </ThemeProvider>,
  );
}

describe('RainfallMapInner crop-first slide', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  const realFetch = globalThis.fetch;

  afterEach(() => {
    vi.unstubAllGlobals();
    globalThis.fetch = realFetch;
    window.localStorage.clear();
  });

  it('renders the crop without touching the full endpoint, and never writes the full cache', async () => {
    fetchMock = vi.fn(async (url: string | URL) => {
      if (String(url).includes('mode=full')) {
        throw new Error('full domain must not be fetched while the crop view is default');
      }
      return new Response(wetCsv('202609171730'), {
        status: 200,
        headers: { 'Content-Type': 'text/csv' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);
    window.localStorage.clear();

    const { getByTestId } = renderCropFirst(new QueryClient());
    await vi.waitFor(() => {
      expect(getByTestId('maplibre-stub')).toHaveAttribute('data-rainfall-count', '2');
    });
    // Crop mode only: exactly one fetch, the crop URL.
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain('lat=22.300');
    // The crop's rows must not pose as a full-domain snapshot in the
    // localStorage cache the whole-region view reads as initialData.
    expect(readNowcastCache()).toBeNull();
  });

  it('"Whole region" tap fetches the full domain while the crop stays on screen', async () => {
    let resolveFull: ((r: Response) => void) | undefined;
    fetchMock = vi.fn(async (url: string | URL) => {
      if (String(url).includes('mode=full')) {
        return new Promise<Response>((resolve) => {
          resolveFull = resolve;
        });
      }
      return new Response(wetCsv('202609171730'), {
        status: 200,
        headers: { 'Content-Type': 'text/csv' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const { getByTestId, getByRole } = renderCropFirst(new QueryClient());
    await vi.waitFor(() => {
      expect(getByTestId('maplibre-stub')).toHaveAttribute('data-rainfall-count', '2');
    });

    fireEvent.click(getByRole('button', { name: 'Switch rainfall map to the whole region' }));

    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(String(fetchMock.mock.calls[1][0])).toContain('mode=full');
    // The crop grid stays painted while the download runs — the upgrade must
    // not blank a view that is already useful.
    expect(getByTestId('maplibre-stub')).toHaveAttribute('data-rainfall-count', '2');

    resolveFull?.(new Response(FULL_CSV, { status: 200, headers: { 'Content-Type': 'text/csv' } }));
    await vi.waitFor(() => {
      expect(getByTestId('maplibre-stub')).toHaveAttribute('data-rainfall-count', '3');
    });
    // Destination naming: once the whole region is up, the chip offers back.
    expect(getByRole('button', { name: 'Switch rainfall map to the nearby view' })).toBeInTheDocument();
  });

  it('crop fetch failure falls back to the full domain automatically', async () => {
    fetchMock = vi.fn(async (url: string | URL) => {
      if (String(url).includes('mode=full')) {
        return new Response(FULL_CSV, { status: 200, headers: { 'Content-Type': 'text/csv' } });
      }
      // The function's 502 contract for an upstream failure.
      return new Response(JSON.stringify({ error: 'upstream_error' }), {
        status: 502,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const { getByTestId } = renderCropFirst(new QueryClient());
    // The crop query's own retry: 1 delays the terminal failure ~1s, then the
    // fallback upgrades to the whole-region fetch — the pre-crop-first
    // behavior — instead of an error overlay over a KB-sized miss.
    await vi.waitFor(
      () => {
        expect(getByTestId('maplibre-stub')).toHaveAttribute('data-rainfall-count', '3');
      },
      { timeout: 5000 },
    );
    expect(String(fetchMock.mock.calls.at(-1)?.[0])).toContain('mode=full');
  });

  it('crop-failure auto-upgrade shows the download spinner, not the error overlay', async () => {
    let resolveFull: ((r: Response) => void) | undefined;
    fetchMock = vi.fn(async (url: string | URL) => {
      if (String(url).includes('mode=full')) {
        return new Promise<Response>((resolve) => {
          resolveFull = resolve;
        });
      }
      return new Response(JSON.stringify({ error: 'upstream_error' }), {
        status: 502,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const { getByTestId, container, queryByText } = renderCropFirst(new QueryClient());
    // Crop fails terminally (~1s retry), auto-upgrade starts the full
    // download: crop, crop retry, then mode=full.
    await vi.waitFor(
      () => expect(fetchMock.mock.calls.length).toBeGreaterThanOrEqual(3),
      { timeout: 5000 },
    );
    expect(String(fetchMock.mock.calls.at(-1)?.[0])).toContain('mode=full');
    // The pane is LOADING at this point: the blocking spinner owns it (the
    // wordless RefreshCw branch — the download hasn't produced a chunk yet),
    // and the crop's failure must not paint the "Failed to load data"
    // overlay beneath the spinner's translucent veil.
    await vi.waitFor(() => {
      expect(container.querySelector('.animate-spin')).toBeInTheDocument();
    }, { timeout: 3000 });
    expect(queryByText('Failed to load data')).not.toBeInTheDocument();

    resolveFull?.(new Response(FULL_CSV, { status: 200, headers: { 'Content-Type': 'text/csv' } }));
    await vi.waitFor(() => {
      expect(getByTestId('maplibre-stub')).toHaveAttribute('data-rainfall-count', '3');
    });
    expect(queryByText('Failed to load data')).not.toBeInTheDocument();
  });

  it('dry-day crop: the auto-inspected user cell misses the wet lattice yet answers no-rain', async () => {
    // The real dry-day payload: every wet cell sits far from the user (here:
    // one cell near Zhaoqing), so the user's own lattice lookup fails on
    // both axes. The crop's coverage box (user ± NOWCAST_CROP_SPAN_DEG)
    // still contains the user, so the readout must open with the honest
    // 0.0 mm/h + "No rain in the next 1 h" answer instead of not rendering.
    const update = hkoStamp(Date.now());
    fetchMock = vi.fn(async (url: string | URL) => {
      if (String(url).includes('mode=full')) {
        throw new Error('crop must not upgrade when it serves a valid grid');
      }
      return new Response(
        [
          HEADER,
          `${update},${hkoStamp(Date.now() + 90 * 60_000)},22.900,113.500,1.00`,
        ].join('\n'),
        { status: 200, headers: { 'Content-Type': 'text/csv' } },
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const { getByTestId } = renderCropFirst(new QueryClient());
    // Auto-inspect opens on the user cell the moment the grid lands; the
    // lattice-miss fallback keeps it alive.
    await vi.waitFor(() => {
      expect(getByTestId('rain-inspect')).toBeInTheDocument();
    });
    expect(getByTestId('rain-inspect')).toHaveTextContent('Kwun Tong');
    expect(getByTestId('rain-inspect')).toHaveTextContent('0.0 mm/h');
    expect(getByTestId('rain-inspect')).toHaveTextContent('No rain in the next 1 h');
  });

  it('double failure (crop 502 + full 502) → overlay retry re-arms BOTH queries', async () => {
    const serverDown = () =>
      new Response(JSON.stringify({ error: 'upstream_error' }), {
        status: 502,
        headers: { 'Content-Type': 'application/json' },
      });
    fetchMock = vi.fn(async () => serverDown());
    vi.stubGlobal('fetch', fetchMock);

    const { getByRole, findByText } = renderCropFirst(new QueryClient());

    // Crop fails (~1s retry), auto-upgrade fires the full fetch, which fails
    // too (~1s retry) → nothing renderable, error overlay. The overlay can
    // paint while the full query's own retry is still pending, so wait for
    // that attempt to land before tapping: the settled double-failure state
    // is crop, crop retry, full, full retry = 4 calls.
    expect(await findByText('Failed to load data', {}, { timeout: 6000 })).toBeInTheDocument();
    await vi.waitFor(
      () => expect(fetchMock.mock.calls.length).toBeGreaterThanOrEqual(4),
      { timeout: 4000 },
    );
    // Let the final 502 commit to React state before tapping: retries are
    // exhausted at this point (crop, crop retry, full, full retry), so a
    // short settle is deterministic. Tapping earlier could read a closure
    // with fullError still unset and skip the full re-arm.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    const callsBeforeRetry = fetchMock.mock.calls.length;

    // One tap must re-arm both: retrying the crop alone would re-hit the
    // known-broken endpoint while the recoverable full fetch sat idle.
    fireEvent.click(getByRole('button', { name: 'Try Again' }));
    await vi.waitFor(() => {
      expect(fetchMock.mock.calls.length).toBeGreaterThan(callsBeforeRetry);
    });
    const retriedUrls = fetchMock.mock.calls
      .slice(callsBeforeRetry)
      .map((call) => String(call[0]));
    expect(retriedUrls.some((u) => u.includes('lat=22.300'))).toBe(true);
    expect(retriedUrls.some((u) => u.includes('mode=full'))).toBe(true);
  });

  it('dry crop (valid, header-only) → no-rain chip, no full fetch', async () => {
    fetchMock = vi.fn(async (url: string | URL) => {
      if (String(url).includes('mode=full')) {
        throw new Error('full domain must not be fetched for a dry crop');
      }
      // api/nowcast.ts crop contract: a fully-dry district is a VALID
      // outcome served as a header-only CSV.
      return new Response(HEADER, { status: 200, headers: { 'Content-Type': 'text/csv' } });
    });
    vi.stubGlobal('fetch', fetchMock);

    const { getByTestId, queryByText } = renderCropFirst(new QueryClient());
    await vi.waitFor(() => {
      expect(getByTestId('no-rain-chip')).toHaveTextContent('No rain detected right now');
    });
    expect(queryByText('Failed to load data')).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('desktop (cropFirst off) never fetches the crop endpoint', async () => {
    fetchMock = vi.fn(async (_url: string | URL, init?: RequestInit) => {
      if (init?.method === 'HEAD') {
        throw new Error('HEAD not expected in these tests (no previous data)');
      }
      return new Response(wetCsv('202609171730'), {
        status: 200,
        headers: { 'Content-Type': 'text/csv' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const { getByTestId } = render(
      <ThemeProvider>
        <LanguageProvider>
          <QueryClientProvider client={new QueryClient()}>
            <RainfallMapInner initialNowcast={null} />
          </QueryClientProvider>
        </LanguageProvider>
      </ThemeProvider>,
    );
    await vi.waitFor(() => {
      expect(getByTestId('maplibre-stub')).toHaveAttribute('data-rainfall-count', '2');
    });
    for (const call of fetchMock.mock.calls) {
      expect(String(call[0])).not.toContain('lat=');
    }
  });

  it('map area stays deck-swipeable during the blocking load, then owns touch once live', async () => {
    let resolveCrop: ((r: Response) => void) | undefined;
    fetchMock = vi.fn(async (url: string | URL) => {
      if (String(url).includes('mode=full')) {
        return new Response(FULL_CSV, { status: 200, headers: { 'Content-Type': 'text/csv' } });
      }
      return new Promise<Response>((resolve) => {
        resolveCrop = resolve;
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const { container, getByTestId } = renderCropFirst(new QueryClient());

    // Pending crop = blocking load: the area must NOT carry no-swipe, or a
    // slow crop-fallback download would trap the user on the slide.
    expect(container.querySelector('.rainfall-map-area.no-swipe')).not.toBeInTheDocument();

    resolveCrop?.(new Response(wetCsv('202609171730'), { status: 200, headers: { 'Content-Type': 'text/csv' } }));
    await vi.waitFor(() => {
      expect(getByTestId('maplibre-stub')).toHaveAttribute('data-rainfall-count', '2');
    });
    // Live map owns touch again: pan yields to MapLibre, not the deck.
    expect(container.querySelector('.rainfall-map-area.no-swipe')).toBeInTheDocument();
  });
});

// ── Tap-to-inspect readout ──────────────────────────────────────────────────
//
// Tapping the map opens the readout chip for the tapped cell (district ·
// rate · verdict); the first grid arrival auto-inspects the user's own cell
// so the pane opens with a verdict, not a territory-wide blob. Fixtures
// stamp their steps relative to Date.now() (HKT-formatted — the one zone
// hkoStepEndToEpoch reads) so the verdicts never rot as the wall clock
// advances: step 1 ends 10 min out (window straddles now → raining-now),
// step 2 ends 40 min out (→ rain-expected).

const pad2 = (n: number) => String(n).padStart(2, '0');

/** "YYYYMMDDHHmm" in HK local time (+08:00, no DST) for hkoStepEndToEpoch. */
function hkoStamp(ms: number): string {
  const t = new Date(ms + 8 * 60 * 60 * 1000);
  return (
    `${t.getUTCFullYear()}${pad2(t.getUTCMonth() + 1)}${pad2(t.getUTCDate())}` +
    `${pad2(t.getUTCHours())}${pad2(t.getUTCMinutes())}`
  );
}

function tapFixtureCsv(): string {
  const update = hkoStamp(Date.now());
  return [
    HEADER,
    `${update},${hkoStamp(Date.now() + 10 * 60_000)},22.300,114.200,1.50`,
    `${update},${hkoStamp(Date.now() + 40 * 60_000)},22.318,114.220,2.00`,
  ].join('\n');
}

// A Last-Modified different from the GET body's — the refresh test needs the
// probe to see a CHANGED file so the query re-downloads and rebuilds the grid.
const LM_REFRESH_HEADER = 'Fri, 18 Sep 2026 08:00:00 GMT';

describe('RainfallMapInner tap-to-inspect', () => {
  const realFetch = globalThis.fetch;

  afterEach(() => {
    vi.unstubAllGlobals();
    globalThis.fetch = realFetch;
    window.localStorage.clear();
  });

  function renderMap(
    queryClient: QueryClient,
    userLocation?: { latitude: number; longitude: number },
  ) {
    const ui = (loc?: { latitude: number; longitude: number }) => (
      <ThemeProvider>
        <LanguageProvider>
          <QueryClientProvider client={queryClient}>
            <RainfallMapInner initialNowcast={null} userLocation={loc} />
          </QueryClientProvider>
        </LanguageProvider>
      </ThemeProvider>
    );
    const utils = render(ui(userLocation));
    return { ...utils, rerenderWith: (loc?: { latitude: number; longitude: number }) => utils.rerender(ui(loc)) };
  }

  function serve(body: string) {
    const fetchMock = vi.fn(async (_url: string | URL, init?: RequestInit) => {
      if (init?.method === 'HEAD') {
        throw new Error('HEAD not expected in these tests (no previous data)');
      }
      return new Response(body, {
        status: 200,
        headers: { 'Last-Modified': LM_NEW_HEADER, 'Content-Type': 'text/csv' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  }

  it('auto-inspects the user cell when the first grid lands', async () => {
    serve(tapFixtureCsv());
    const { getByTestId } = renderMap(new QueryClient(), { latitude: 22.3, longitude: 114.2 });

    await vi.waitFor(() => {
      expect(getByTestId('rain-inspect')).toHaveTextContent('Kwun Tong');
    });
    // The on-map indicator sits on the user's own cell from the start.
    expect(getByTestId('inspect-marker')).toHaveAttribute('data-lat', '22.3');
    expect(getByTestId('inspect-marker')).toHaveAttribute('data-lng', '114.2');
    // Half-hourly 1.5 mm reads as 3.0 mm/h, and the straddling wet window
    // means the pane opens with a verdict, not just a rate.
    expect(getByTestId('rain-inspect')).toHaveTextContent('3.0 mm/h');
    expect(getByTestId('rain-inspect')).toHaveTextContent('Raining now');
  });

  it('a location that lands after the grid still auto-inspects', async () => {
    serve(tapFixtureCsv());
    const { getByTestId, queryByTestId, rerenderWith } = renderMap(new QueryClient());

    // Cache-seeded grid beats the location prop: the chip must not open on
    // some default cell...
    await vi.waitFor(() => {
      expect(getByTestId('maplibre-stub')).toHaveAttribute('data-rainfall-count', '1');
    });
    expect(queryByTestId('rain-inspect')).not.toBeInTheDocument();

    // ...then the location resolves and the chip opens on the user's cell.
    rerenderWith({ latitude: 22.3, longitude: 114.2 });
    await vi.waitFor(() => {
      expect(getByTestId('rain-inspect')).toHaveTextContent('3.0 mm/h');
    });
    expect(getByTestId('rain-inspect')).toHaveTextContent('Raining now');
  });

  it('tap opens the readout for the tapped cell, close dismisses it', async () => {
    serve(tapFixtureCsv());
    const { getByTestId, getByRole, queryByTestId } = renderMap(new QueryClient());

    await vi.waitFor(() => {
      expect(getByTestId('maplibre-stub')).toHaveAttribute('data-rainfall-count', '1');
    });
    // No user location → no auto-inspect: the chip stays closed until tapped.
    expect(queryByTestId('rain-inspect')).not.toBeInTheDocument();

    fireEvent.click(getByTestId('maplibre-stub'));
    const chip = getByTestId('rain-inspect');
    expect(chip).toHaveTextContent('Kwun Tong');
    expect(chip).toHaveTextContent('3.0 mm/h');
    expect(chip).toHaveTextContent('Raining now');
    // The readout travels with an on-map marker at the tapped point.
    expect(getByTestId('inspect-marker')).toHaveAttribute('data-lat', '22.3');
    expect(getByTestId('inspect-marker')).toHaveAttribute('data-lng', '114.2');

    fireEvent.click(getByRole('button', { name: 'Close rainfall readout' }));
    expect(queryByTestId('rain-inspect')).not.toBeInTheDocument();
    // Dismissing the readout dismisses the indicator too — no orphaned dot.
    expect(queryByTestId('inspect-marker')).not.toBeInTheDocument();
  });

  it('a new tap re-anchors the single indicator — the old one disappears', async () => {
    serve(tapFixtureCsv());
    const { getByTestId, getAllByTestId } = renderMap(new QueryClient());

    await vi.waitFor(() => {
      expect(getByTestId('maplibre-stub')).toHaveAttribute('data-rainfall-count', '1');
    });
    fireEvent.click(getByTestId('maplibre-stub')); // (114.2, 22.3)
    expect(getByTestId('inspect-marker')).toHaveAttribute('data-lat', '22.3');

    // Second tap: exactly ONE indicator, at the NEW point — the readout
    // follows it (the dry-PRD cell answers 0.0 mm/h with no district).
    fireEvent.click(getByTestId('map-tap-dry-prd')); // (113.5, 22.9)
    const markers = getAllByTestId('inspect-marker');
    expect(markers).toHaveLength(1);
    expect(markers[0]).toHaveAttribute('data-lat', '22.9');
    expect(markers[0]).toHaveAttribute('data-lng', '113.5');
    expect(getByTestId('rain-inspect')).toHaveTextContent('0.0 mm/h');
  });

  it('tap outside the coverage box opens nothing', async () => {
    serve(tapFixtureCsv());
    const { getByTestId, queryByTestId } = renderMap(new QueryClient());

    await vi.waitFor(() => {
      expect(getByTestId('maplibre-stub')).toHaveAttribute('data-rainfall-count', '1');
    });
    // Vancouver tap: outside the PRD coverage box → no honest cell → no chip,
    // and no floating marker either — a dead tap shows nothing at all.
    fireEvent.click(getByTestId('map-tap-far'));
    expect(queryByTestId('rain-inspect')).not.toBeInTheDocument();
    expect(queryByTestId('inspect-marker')).not.toBeInTheDocument();
  });

  it('dry-day lattice miss inside the PRD box answers no-rain (full pane)', async () => {
    // A ≥ 1 h horizon so the no-rain verdict survives the sub-hour rule
    // (tapFixtureCsv's 40-min horizon deliberately sheds it).
    const update = hkoStamp(Date.now());
    serve([
      HEADER,
      `${update},${hkoStamp(Date.now() + 90 * 60_000)},22.300,114.200,1.50`,
    ].join('\n'));
    const { getByTestId } = renderMap(new QueryClient());

    await vi.waitFor(() => {
      expect(getByTestId('maplibre-stub')).toHaveAttribute('data-rainfall-count', '1');
    });
    // (113.5, 22.9) misses the wet lattice on both axes but sits inside the
    // published PRD box — HKO-published dry, not a gap: the chip must open
    // with the honest zero-rain answer (no district name — far from HK).
    fireEvent.click(getByTestId('map-tap-dry-prd'));
    expect(getByTestId('rain-inspect')).toHaveTextContent('0.0 mm/h');
    expect(getByTestId('rain-inspect')).toHaveTextContent('No rain in the next 1 h');
  });

  it('rate follows the painted step while the verdict stays anchored to now', async () => {
    serve(tapFixtureCsv());
    const { getByTestId, getByRole } = renderMap(new QueryClient());

    await vi.waitFor(() => {
      expect(getByTestId('maplibre-stub')).toHaveAttribute('data-rainfall-count', '1');
    });
    fireEvent.click(getByTestId('maplibre-stub'));
    expect(getByTestId('rain-inspect')).toHaveTextContent('3.0 mm/h');

    // Scrub to the second step: the tapped cell is dry there, so the rate
    // drops to 0.0 — but the verdict keeps describing NOW ("Raining now"),
    // which is the question the chip exists to answer.
    fireEvent.change(getByRole('slider'), { target: { value: '1' } });
    const chip = getByTestId('rain-inspect');
    expect(chip).toHaveTextContent('0.0 mm/h');
    expect(chip).toHaveTextContent('Raining now');
  });

  it('a grid refresh never re-opens a dismissed readout', async () => {    let gets = 0;
    const fetchMock = vi.fn(async (_url: string | URL, init?: RequestInit) => {
      if (init?.method === 'HEAD') {
        // Probe reports a changed file → the refresh re-downloads and the
        // grid identity actually changes.
        return new Response(null, { status: 200, headers: { 'Last-Modified': LM_REFRESH_HEADER } });
      }
      gets += 1;
      const body = gets === 1 ? tapFixtureCsv() : DRY_CSV;
      return new Response(body, {
        status: 200,
        headers: { 'Last-Modified': LM_NEW_HEADER, 'Content-Type': 'text/csv' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const { getByTestId, getByRole, queryByTestId } = renderMap(
      new QueryClient(),
      { latitude: 22.3, longitude: 114.2 },
    );

    await vi.waitFor(() => expect(getByTestId('rain-inspect')).toBeInTheDocument());
    fireEvent.click(getByRole('button', { name: 'Close rainfall readout' }));
    expect(queryByTestId('rain-inspect')).not.toBeInTheDocument();

    // Refresh lands a NEW grid (the dry one — the no-rain chip proves the
    // transition processed): the dismissed readout must stay closed.
    fireEvent.click(getByRole('button', { name: 'Refresh gridded nowcast' }));
    await vi.waitFor(() => {
      expect(getByTestId('no-rain-chip')).toBeInTheDocument();
    });
    expect(queryByTestId('rain-inspect')).not.toBeInTheDocument();
  });

  it('a dismissal before the location lands keeps the chip closed', async () => {
    serve(tapFixtureCsv());
    const { getByTestId, getByRole, queryByTestId, rerenderWith } = renderMap(new QueryClient());

    await vi.waitFor(() => {
      expect(getByTestId('maplibre-stub')).toHaveAttribute('data-rainfall-count', '1');
    });
    // Tap and close while no location exists yet — the auto-inspect slot
    // has never fired.
    fireEvent.click(getByTestId('maplibre-stub'));
    expect(getByTestId('rain-inspect')).toBeInTheDocument();
    fireEvent.click(getByRole('button', { name: 'Close rainfall readout' }));
    expect(queryByTestId('rain-inspect')).not.toBeInTheDocument();

    // GPS resolves late: the chip must NOT re-open itself — a dismissal
    // always wins, whatever order it arrives in.
    rerenderWith({ latitude: 22.3, longitude: 114.2 });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(queryByTestId('rain-inspect')).not.toBeInTheDocument();
  });
});
