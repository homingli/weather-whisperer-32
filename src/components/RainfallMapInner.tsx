import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CloudRain, MapPinned, Maximize2, RefreshCw, Umbrella, X } from 'lucide-react';
import { useLanguage, formatString } from '@/contexts/LanguageContext';
import { useIsMobile } from '@/hooks/useIsMobile';
import { useMinuteTick } from '@/hooks/useMinuteTick';
import { PRD_BOUNDS } from '@/lib/hko-weather';
import { TIMING, NOWCAST_CROP_SPAN_DEG } from '@/lib/constants';
import { parseRainfallCSVText, buildRainGrid, type RainGrid } from '@/lib/rainfallGrid';
import { RAINFALL_BANDS } from '@/lib/rainfallBands';
import { inspectRainCell, type RainCellInspection, type RainCoverageBox } from '@/lib/rainfallInspect';
import { scheduleCacheWrite, touchNowcastCache, type NowcastCacheRead } from '@/lib/nowcastCache';
import { fetchLocalRainNowcast, localNowcastQueryKey } from '@/lib/nowcastLocal';
import { MapLibreMap } from './MapLibreMap';
import { rainfallGridToGeoJson } from '@/lib/rainfallGeoJson';
import {
  NowcastTimelineBar,
  MapTopRightControls,
  SlowChip,
  MapErrorOverlay,
  StaleErrorPill,
  MapLegend,
  type UserLocation,
} from './NowcastMapShared';
import { useAutoplayStep, useSlowFlag, useBasemapDark, useMapLockRef } from '@/hooks/useNowcastMap';

interface NowcastResult {
  /** null = well-formed payload with zero rain cells (a dry nowcast —
   *  valid data, same contract as nowcastLocal.ts's crop). The map renders
   *  the basemap with the no-rain chip instead of an error overlay. */
  grid: RainGrid | null;
  updateTime: string;
  lastModified: number;
}

// Two basemap styles: a light/clean Carto Positron tile and a dark Carto
// Dark Matter tile. The map theme defaults to the app theme (synced via
// useBasemapDark) but the switch button lets the user flip it
// independently. Tile keys are stable across the theme switch so the
// layer component remounts and fetches the new tile set on each toggle.

// Convert a grid extent into a {minLat, maxLat, minLon, maxLon} bounds object
// for the viewport-fit effect. The grid is bounded by the first/last observed
// cell centers; we expand by half a cell using the spacing between the two
// outermost centers so the fit bounds the actual painted extent.
function gridBounds(grid: RainGrid): { minLat: number; maxLat: number; minLon: number; maxLon: number } {
  const { rows, cols, cellLats, cellLons } = grid;
  const halfLatSouth = rows >= 2 ? (cellLats[0] - cellLats[1]) / 2 : 0.009;
  const halfLatNorth = rows >= 2 ? (cellLats[rows - 1] - cellLats[rows - 2]) / 2 : 0.009;
  const halfLonWest = cols >= 2 ? (cellLons[0] - cellLons[1]) / 2 : 0.0095;
  const halfLonEast = cols >= 2 ? (cellLons[cols - 1] - cellLons[cols - 2]) / 2 : 0.0095;
  return {
    minLat: cellLats[0] + halfLatSouth,
    maxLat: cellLats[rows - 1] + halfLatNorth,
    minLon: cellLons[0] + halfLonWest,
    maxLon: cellLons[cols - 1] + halfLonEast,
  };
}

// total is null when Content-Length is missing (mobile carriers, HTTP/2/3,
// or the streaming function response, whose length is unknown until the
// filter has run). The UI then switches from a determinate bar to an
// indeterminate animation so the user sees progress instead of a stuck 0%
// bar for the whole download.
type ProgressCallback = (received: number, total: number | null) => void;

// Same base-URL convention as src/lib/nowcastLocal.ts: web builds call the
// same-origin endpoint (Vercel serves /api/nowcast in prod; the Vite dev
// proxy routes it to HKO's raw file — dev has no functions — and the client
// parser drops zeros either way); native builds point VITE_API_BASE at the
// deployed site so the Capacitor webview reaches the same function. The
// function's mode=full streams only value>0 rows (the raw file is ~2.7 MB,
// 98.8% zeros) and forwards HKO's Last-Modified for the freshness probe.
const API_BASE = import.meta.env.VITE_API_BASE ?? '';
const NOWCAST_CSV_URL = `${API_BASE}/api/nowcast?mode=full`;

// Append a one-off cache-busting param regardless of whether the base URL
// carries a query string — NOWCAST_CSV_URL always does today (`?mode=full`),
// but the cache-miss guarantee must not silently break if that ever changes.
const withOneOffParam = (url: string, param: string): string =>
  `${url}${url.includes('?') ? '&' : '?'}${param}=${Date.now()}`;

/** Query cache key, hoisted so queryFn's freshness probe can read the
 *  previous result through queryClient.getQueryData. */
const NOWCAST_QUERY_KEY = ['hkoGriddedRainfallNowcast'] as const;

/** Bounds of the crop box around a location, used when the crop grid is
 *  null (fully dry district) and for the tap-to-inspect coverage box: the
 *  viewport/readout must treat exactly the square the server crops
 *  (NOWCAST_CROP_SPAN_DEG, drift-guard-pinned to api/nowcast.ts's
 *  CROP_SPAN_DEG) as authoritative, instead of zooming to the whole PRD as
 *  if something were there to see. */
function cropBoxBounds(loc: UserLocation) {
  return {
    minLat: loc.latitude - NOWCAST_CROP_SPAN_DEG,
    maxLat: loc.latitude + NOWCAST_CROP_SPAN_DEG,
    minLon: loc.longitude - NOWCAST_CROP_SPAN_DEG,
    maxLon: loc.longitude + NOWCAST_CROP_SPAN_DEG,
  };
}

/** Shared parse→cache→result tail for both fetch paths (stream,
 * no-stream fallback). A well-formed payload with zero rain cells resolves
 * as a valid dry result (grid null) rather than an error — on a rainless
 * day HKO publishes all-zero rows, and surfacing that as a fetch failure
 * made "no rain" indistinguishable from "not fetching". Only a body without
 * a usable update time (truncated, non-CSV, captive portal) throws. */
function finishNowcastParse(parsed: ReturnType<typeof parseRainfallCSVText>, lastModified: number): NowcastResult {
  if (!parsed.updateTime) throw new Error('Malformed nowcast payload: no update time');
  scheduleCacheWrite(parsed.rows, parsed.updateTime, lastModified);
  return { grid: buildRainGrid(parsed.rows), updateTime: parsed.updateTime, lastModified };
}

const fetchRainfallNowcast = async (
  bustCaches: boolean,
  onProgress?: ProgressCallback,
  externalSignal?: AbortSignal,
): Promise<NowcastResult> => {
  // Stall-aware timeout: the abort fires when NO bytes have arrived for
  // NOWCAST_STALL_TIMEOUT_MS — the timer resets on every chunk, so a
  // healthy-but-slow download runs to completion. The previous fixed 30 s
  // total deadline killed in-progress streams on slow connections, which
  // surfaced as NS_BINDING_ABORTED and then burned a full re-download on
  // React Query's retry (HML-43). The timer also covers the headers wait:
  // no first byte within 10 s means the connection is dead anyway.
  const controller = new AbortController();
  let stallTimerId: ReturnType<typeof setTimeout> | undefined;
  const armStallTimer = () => {
    clearTimeout(stallTimerId);
    stallTimerId = setTimeout(() => {
      controller.abort(new DOMException(
        `Rainfall nowcast stalled: no bytes for ${TIMING.NOWCAST_STALL_TIMEOUT_MS}ms`,
        'TimeoutError'
      ));
    }, TIMING.NOWCAST_STALL_TIMEOUT_MS);
  };
  armStallTimer();

  // Forward React Query's signal so a manual refetch / unmount / cache
  // eviction cancels the in-flight read. Without this, a refetchInterval
  // could overlap a previous 30 s fetch and leak bandwidth for the full
  // timeout window. `detachExternal` returns a cleanup (or null) that
  // finally-block invokes; it captures the listener reference so add +
  // remove see the same function identity.
  const detachExternal = (() => {
    if (!externalSignal) return null;
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason);
      return null;
    }
    const onAbort = () => controller.abort(externalSignal.reason);
    externalSignal.addEventListener('abort', onAbort);
    return () => externalSignal.removeEventListener('abort', onAbort);
  })();

  try {
    // bustCaches (set by queryFn whenever the probe didn't confirm the file
    // unchanged) appends a one-off param: a URL the HTTP caches in front of
    // this fetch (browser HTTP cache, Vercel edge) have never seen is a
    // guaranteed miss in both, so the download is HKO's live body.
    const url = bustCaches ? `${NOWCAST_CSV_URL}&bust=${Date.now()}` : NOWCAST_CSV_URL;
    const response = await fetch(url, {
      signal: controller.signal,
    });
    if (!response.ok) throw new Error('Failed to fetch gridded rainfall nowcast');

    // Parse last-modified header for adaptive refetch scheduling
    const lmHeader = response.headers.get('last-modified');
    const lastModified = lmHeader ? new Date(lmHeader).getTime() : Date.now();

    const contentLength = response.headers.get('content-length');
    const total = contentLength ? parseInt(contentLength, 10) : null;

    if (response.body) {
      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let received = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        // Progress = liveness: restart the stall window on every chunk.
        armStallTimer();
        chunks.push(value);
        received += value.length;
        onProgress?.(received, total);
      }

      // Yield to React so it can render the final progress state
      // before synchronous parsing blocks the main thread.
      await new Promise(resolve => setTimeout(resolve, 0));

      // Concatenate all chunks into one typed array
      const allChunks = new Uint8Array(received);
      let position = 0;
      for (const chunk of chunks) {
        allChunks.set(chunk, position);
        position += chunk.length;
      }

      const csvText = new TextDecoder().decode(allChunks);
      // Persist the sparse parsed rows for next mount (15-min TTL; ~10×
      // smaller than the raw CSV since 98.8% of rows are 0.00). Deferred to
      // an idle slot so the React commit that releases the map lock isn't
      // blocked. writeNowcastCache is still exported for tests that want
      // immediate persistence. (The write itself lives in
      // finishNowcastParse, shared with the no-stream fallback path.)
      return finishNowcastParse(parseRainfallCSVText(csvText), lastModified);
    }

    // Fallback: no ReadableStream (very old browsers only — HKO always sends
    // one). The stall timer armed before fetch() still covers this await;
    // .text() exposes no chunk boundary, so it cannot be re-armed mid-body —
    // a body slower than one full stall window trips the abort here.
    const csvText = await response.text();
    return finishNowcastParse(parseRainfallCSVText(csvText), lastModified);
  } finally {
    clearTimeout(stallTimerId);
    detachExternal?.();
  }
};

/**
 * HEAD-probe the nowcast's Last-Modified without downloading the body.
 * Used before scheduled background refetches: HKO ignores
 * If-Modified-Since/If-None-Match (verified 2026-09-28 — both return 200
 * with the full body), so the only cheap freshness check is a HEAD compare.
 * The probe targets /api/nowcast?mode=full, whose HEAD handler answers from
 * HKO's headers-only response — no body crosses the wire in either hop.
 * Returns null when the header is missing or the probe fails — the caller
 * then falls through to the full GET. A query-cancellation abort propagates
 * so React Query sees the cancellation instead of a pointless full GET.
 *
 * No service-worker route touches this endpoint (caching a nowcast made
 * the refresh button serve one-cycle-stale data — see vite.config.ts), and
 * the probe URL carries a one-off param so no HTTP cache can answer it
 * with a stale Last-Modified. Native builds run no SW at all.
 */
async function fetchNowcastLastModified(signal: AbortSignal): Promise<number | null> {
  // Bound the probe with the same stall budget as the GET: a HEAD that never
  // completes must not wedge queryFn (and isFetching) open indefinitely —
  // the exact HML-43 failure class the GET path was hardened against.
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(new DOMException('HEAD probe timed out', 'TimeoutError'));
  }, TIMING.NOWCAST_STALL_TIMEOUT_MS);
  const onOuterAbort = () => controller.abort(signal.reason);
  if (signal.aborted) controller.abort(signal.reason);
  else signal.addEventListener('abort', onOuterAbort);
  try {
    // One-off param: a URL no HTTP cache (browser or Vercel edge) has ever
    // seen is a guaranteed miss in both, so the probe always carries live
    // HKO headers. A stale edge probe answering the OLD Last-Modified would
    // make the freshness gate in queryFn treat the file as unchanged and
    // skip the download — a silent refresh no-op for up to one CDN TTL
    // after each HKO publish.
    const res = await fetch(withOneOffParam(NOWCAST_CSV_URL, 'probe'), {
      method: 'HEAD',
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const lm = res.headers.get('last-modified');
    if (!lm) return null;
    const t = new Date(lm).getTime();
    return Number.isFinite(t) ? t : null;
  } catch (err) {
    // Outer cancellation (query supersede / unmount) must propagate so React
    // Query sees it; our own timeout just means "probe failed" → full GET.
    if (signal.aborted) throw err;
    return null;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', onOuterAbort);
  }
}

export default function RainfallMapInner({
  userLocation,
  initialNowcast,
  cropFirst = false,
}: {
  userLocation?: UserLocation;
  /** Cached sparse rows from the 15-min localStorage cache. When present, we
   *  build the grid once at mount and hand the result to React Query as
   *  initialData so the first render shows the parsed grid with no network
   *  round-trip and no loading state. Carries the source CSV's Last-Modified
   *  so the first background refetch can HEAD-probe instead of downloading. */
  initialNowcast?: NowcastCacheRead | null;
  /** Crop-first mode (the mobile deck slide): render the KB-sized district
   *  crop — the same query the rain-start banner auto-loads — as the default
   *  view, and fetch the full PRD domain only when the user asks ("Whole
   *  region" chip) or the crop is unavailable. The full payload is sparse
   *  rain rows, so it is largest exactly during rain events — the moment a
   *  3–10 s download is most likely to lose the user. Desktop keeps the
   *  full-domain-first behavior. Requires `userLocation`: without coords
   *  there is no crop to fetch and no box to frame. */
  cropFirst?: boolean;
}) {
  const viewportInit = useRef(false);
  const prevUserLoc = useRef<string | null>(null);
  const [activeStepIndex, setActiveStepIndex] = useState(0);
  const [downloadProgress, setDownloadProgress] = useState<number | null>(null);
  // Used only when Content-Length is missing: an animated bar with no fill
  // percentage. Kept separate from downloadProgress so we can render either
  // mode without a sentinel like -1.
  const [bytesReceived, setBytesReceived] = useState<number | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  // Tap-to-inspect: the map coordinate whose cell readout chip is open.
  // Null = chip closed (initial, dismissed, or no honest cell to describe).
  const [inspectPoint, setInspectPoint] = useState<{ lat: number; lon: number } | null>(null);
  // Scope toggle (cropFirst only). True once the user (or the crop-failure
  // fallback below) asked for the whole-region view; the full query stays
  // disabled until then, so opening the map slide never downloads it.
  const [showFull, setShowFull] = useState(false);
  const { basemapIsDark, toggleBasemap } = useBasemapDark();

  // Build the grid from the cached rows once at mount. Memoized on
  // initialNowcast so subsequent renders (and subsequent refetches) don't
  // rebuild. On failure we return null and let the queryFn handle it like a
  // cold start — no special error path needed because the network fetch will
  // overwrite the cache anyway.
  const cachedResult = useMemo<NowcastResult | null>(() => {
    if (!initialNowcast) return null;
    try {
      const grid = buildRainGrid(initialNowcast.rows);
      if (!grid) return null;
      // Carry the real Last-Modified through (unlike the old CSV cache,
      // which couldn't): the background refetch HEAD-probes against it to
      // skip the download while the source file is unchanged.
      return {
        grid,
        updateTime: initialNowcast.updateTime,
        lastModified: initialNowcast.lastModified,
      };
    } catch {
      return null;
    }
  }, [initialNowcast]);
  // When the cached rows were written. The inner can mount long after the
  // shell read the cache (mount gate, useMapMountGate), so the rows must be
  // stamped with their own age: past the TTL they read as stale and React
  // Query probes on mount instead of serving the start-up snapshot as fresh.
  const rowsWrittenAt = initialNowcast?.cachedAt ?? 0;

  // Same 1080px breakpoint as the rest of the app (shared refcounted
  // matchMedia listener in useIsMobile).
  const isMobile = useIsMobile();
  // Two levels above the old 6/7 floor: the widest allowed view stops at
  // district scale — zoomed further out the cells smear into a region-wide
  // blob that reads as "raining over everything", the exact misread this
  // map exists to fix.
  const minZoom = isMobile ? 8 : 9;

  // ── District crop query (cropFirst only) ──
  // Subscribes to the SAME React Query cache entry the rain-start banner's
  // auto-load (useNowcastAutoLoad) fills, so reaching this slide usually
  // finds the KB-sized crop already in memory and the map paints with no
  // network round-trip. This observer can also fire the fetch itself when
  // the slide is reached before idle-arming ran (fast swipe). Refresh
  // cadence mirrors the auto-load hook so either observer keeps the entry
  // fresh. The crop never touches the localStorage full-domain cache — the
  // crop's rows must not pose as a full-domain snapshot (see
  // fetchLocalRainNowcast, which does no scheduleCacheWrite).
  const cropLat = cropFirst && userLocation ? userLocation.latitude : undefined;
  const cropLon = cropFirst && userLocation ? userLocation.longitude : undefined;
  const cropQuery = useQuery({
    queryKey:
      cropLat !== undefined && cropLon !== undefined
        ? localNowcastQueryKey(cropLat, cropLon)
        : ['hkoLocalRainNowcast', 'no-city'],
    queryFn: ({ signal }) => fetchLocalRainNowcast(cropLat!, cropLon!, signal),
    enabled: cropLat !== undefined && cropLon !== undefined,
    staleTime: TIMING.NOWCAST_CACHE_TTL_MS,
    refetchInterval: (query) => {
      const cachedAt = query.state.dataUpdatedAt;
      if (!cachedAt) return TIMING.NOWCAST_CACHE_TTL_MS;
      // Floor at the failure-retry cadence, same rationale as the full query
      // below: a negative raw delta after a failed refresh would disable the
      // auto-refresh timer for the rest of the session.
      return Math.max(
        cachedAt + TIMING.NOWCAST_CACHE_TTL_MS - Date.now(),
        TIMING.REFETCH_ON_FAILURE_MS,
      );
    },
    retry: 1,
    retryDelay: 1000,
  });

  // Crop fetch failed with nothing to show: fall back to the full domain so
  // the slide degrades to the pre-crop-first behavior instead of an error
  // overlay over a KB-sized miss. A failed REFRESH with crop data still on
  // screen is NOT this case — the stale pill covers it and the crop view
  // stays (the scope adjustment below only acts when there is no crop data).
  const cropUnavailable = cropFirst && cropQuery.isError && !cropQuery.data;

  const queryClient = useQueryClient();
  const {
    data: fullData,
    error: fullError,
    isLoading: fullIsLoading,
    isFetching: fullIsFetching,
    refetch: fullRefetch,
  } = useQuery({
    // Crop-first keeps the ~sparse download parked until the whole-region
    // view is requested (chip tap) or the crop endpoint failed outright;
    // desktop fetches as before. initialData from the localStorage cache
    // makes a user's second whole-region visit instant within the TTL.
    enabled: !cropFirst || showFull || cropUnavailable,
    queryKey: NOWCAST_QUERY_KEY,
    queryFn: async ({ signal }) => {
      // Don't pre-seed progress: keep showing the spinner until the first
      // chunk actually arrives. Pre-seeding to 0 races with React 18's
      // auto-batching and produces a stuck-at-0% bar in the indeterminate
      // path (no Content-Length → no onProgress ever fires).
      setDownloadProgress(null);
      setBytesReceived(null);
      // Freshness probe: when we already hold data and the server's file
      // hasn't changed since, skip the download entirely (HML-43).
      // Covers both the 15-min background refetch and a cache-hit mount
      // whose localStorage TTL has lapsed. touchNowcastCache restarts the
      // localStorage TTL so the next mount keeps hitting the cache too.
      let bustCaches = false;
      const prev = queryClient.getQueryData<NowcastResult>(NOWCAST_QUERY_KEY);
      if (prev && prev.lastModified > 0) {
        const remote = await fetchNowcastLastModified(signal);
        if (remote !== null && remote === prev.lastModified) {
          touchNowcastCache();
          return prev;
        }
        // The probe confirmed a change — OR it failed and freshness is
        // unknown. Either way no cached copy can be trusted, so bust every
        // HTTP cache on the path: the function's `stale-while-revalidate=
        // 600` otherwise lets Chrome (and, within s-maxage=300, the Vercel
        // edge) answer with the PREVIOUS body while revalidating, and a
        // probe outage would then report stale data as a successful
        // refresh. A one-off query param is a guaranteed miss in both
        // caches; it applies only on this decided-download path, so
        // ambient loads keep the CDN's shielding of HKO.
        bustCaches = true;
      }
      return await fetchRainfallNowcast(bustCaches, (received, total) => {
        if (total !== null && total > 0) {
          setDownloadProgress(Math.round((received / total) * 100));
          setBytesReceived(null);
        } else {
          setDownloadProgress(null);
          setBytesReceived(received);
        }
      }, signal);
    },
    // 15-min TTL aligned with the localStorage cache. Within this window
    // the cached CSV is served as initialData (see below) and React Query
    // considers it fresh — no fetch on mount, on focus, or on reconnect.
    staleTime: TIMING.NOWCAST_CACHE_TTL_MS,
    refetchInterval: (query) => {
      // Schedule the next refetch for when the cache TTL expires, so the
      // background refresh always lines up with cache invalidation. Uses
      // dataUpdatedAt (set by initialDataUpdatedAt below for cache hits) as
      // the anchor so the cache TTL and the refetch cadence stay in sync.
      const cachedAt = query.state.dataUpdatedAt;
      if (!cachedAt) return TIMING.NOWCAST_CACHE_TTL_MS;
      // Floor at the failure-retry cadence: after a failed cycle the raw
      // delta goes negative, and query-core's isValidTimeout (>= 0) treats
      // a negative interval as "no timer" — the auto-refresh would
      // silently die for the session on the first failed fetch. Visible
      // now that the SW no longer masks GET failures. Mirrors
      // useNowcastAutoLoad.
      return Math.max(
        cachedAt + TIMING.NOWCAST_CACHE_TTL_MS - Date.now(),
        TIMING.REFETCH_ON_FAILURE_MS,
      );
    },
    initialData: cachedResult ?? undefined,
    // The cache's own write time, not the mount time. Without it query-core
    // defaults the anchor to the query's creation moment, and a late-mounted
    // inner (mount gate, useMapMountGate) served a start-up snapshot as fresh
    // for a whole TTL. rowsWrittenAt is read off the persisted snapshot — a
    // pure read the React compiler accepts, unlike a Date.now() call here.
    initialDataUpdatedAt: cachedResult ? rowsWrittenAt : 0,
    // One automatic retry on transient failure (cell-edge blip, Vercel edge
    // hiccup). After the retry fails, the query settles into error state
    // and the UI shows the stale-data indicator (previous fetch's grid
    // still on screen) or the full-screen error overlay (no data).
    retry: 1,
    retryDelay: 1000,
  });

  // ── Active source: what is actually on screen ──
  // Crop-first: the crop grid renders by default; a whole-region request
  // keeps the crop visible until the full grid arrives (no loading flash
  // over an already-useful view). Once the full grid exists it wins while
  // showFull holds. Desktop: the full grid is the only source.
  const cropResult = cropQuery.data ?? null;
  const activeResult: { grid: RainGrid | null; updateTime: string } | null = cropFirst
    ? (showFull ? (fullData ?? cropResult) : cropResult)
    : (fullData ?? null);
  // True when what is on screen came from the crop query (drives whose
  // error/fetch state the pill, retry button and refresh control reflect).
  const onScreenIsCrop = cropFirst && !(showFull && fullData);

  // Tap-to-inspect coverage box, per on-screen source: the crop pane covers
  // the square the server cropped around the user (± NOWCAST_CROP_SPAN_DEG);
  // the whole-region pane covers the published PRD box. The wire grid only
  // carries WET cells, so without this a dry-day tap (or the auto-inspect of
  // the user's own cell) misses the wet lattice and the readout silently
  // never renders — inspectRainCell turns in-box lattice misses into the
  // honest 0.0 mm/h + no-rain answer. Null only when a crop pane has no
  // user location at all (no box to claim → dead taps, as before).
  const inspectCoverage: RainCoverageBox | null = onScreenIsCrop
    ? (userLocation ? cropBoxBounds(userLocation) : null)
    : PRD_BOUNDS;

  const grid = activeResult?.grid ?? null;
  const stepCount = grid?.stepCount ?? 0;
  const stepTimes = grid?.stepTimes ?? [];
  const updateTime = activeResult?.updateTime || '';
  const dataBounds = grid ? gridBounds(grid) : null;
  // A dry district crop builds no grid: frame the crop box itself so the
  // (empty) view stays on the neighborhood the "no rain" verdict covers —
  // but only while the crop IS the on-screen source. A dry WHOLE-region
  // payload must frame the PRD (the data the user asked for), not snap back
  // to the district box.
  const activeBounds = dataBounds
    ?? (cropFirst && onScreenIsCrop && userLocation ? cropBoxBounds(userLocation) : null)
    ?? (cropFirst ? PRD_BOUNDS : null);
  const rainfallGeoJson = useMemo(
    () => grid ? rainfallGridToGeoJson(grid, activeStepIndex) : undefined,
    [grid, activeStepIndex],
  );
  const { t, language } = useLanguage();

  // Tap-to-inspect readout, computed here (not in the chip) because the SAME
  // object gates the on-map indicator: a tap with no honest cell to describe
  // shows nothing at all, as before. "Now" comes from useMinuteTick (the
  // render-safe wall clock) so the "in ~N min" phrasing stays honest without
  // a Date.now() call in a render body; the rate follows the ACTIVE timeline
  // step — the one the map is painting — while the verdict is always anchored
  // to now, independent of scrubbing.
  const now = useMinuteTick();
  const inspection = useMemo<RainCellInspection | null>(
    () => (inspectPoint && grid ? inspectRainCell(grid, inspectPoint.lat, inspectPoint.lon, activeStepIndex, language, now, inspectCoverage) : null),
    [inspectPoint, grid, activeStepIndex, language, now, inspectCoverage],
  );
  const inspectAnchor = inspectPoint && inspection ? inspectPoint : null;

  // Blocking load: nothing renderable yet AND the source we are waiting on is
  // still loading — the full-screen spinner/progress state. Crop-first with
  // any grid on screen is NEVER blocking: the whole-region download runs
  // behind a live view (its progress rides the thin top bar instead), and a
  // background crop refresh behind a live region view must not flash a
  // spinner over it.
  const blockingLoad = cropFirst
    ? showFull && fullData
      ? false
      : showFull
        ? !cropResult && (cropQuery.isLoading || fullIsLoading)
        : cropQuery.isLoading
    : !fullData && fullIsLoading;

  // Overlay vs pill split, per active source: an error with nothing on
  // screen blocks (overlay); an error with data on screen degrades to the
  // pill so the map stays interactive. By design, a "Nearby view" tap during
  // a crop outage lands here as the overlay — nearby data genuinely failed —
  // and the scope chip above it stays as the documented escape hatch back to
  // the working region view.
  const activeSourceError = onScreenIsCrop ? !!cropQuery.error : !!fullError;
  // While the crop-failure auto-upgrade download is in flight the pane is
  // LOADING, not failed — blockingLoad's spinner owns it. The overlay must
  // not render beneath that spinner: its "failed / retry" copy contradicts
  // the download in progress and, through the spinner's translucent veil,
  // reads as a dead end. If the download fails too, fullIsLoading drops and
  // the overlay returns with a retry that re-arms both queries (below).
  const upgradeDownloadInFlight = cropUnavailable && fullIsLoading;
  const blockingError = !activeResult && activeSourceError && !upgradeDownloadInFlight;
  const staleError = !!activeResult && activeSourceError;
  const activeIsFetching = onScreenIsCrop ? cropQuery.isFetching : fullIsFetching;
  // Retry for the overlay/pill: follows the on-screen source — but when the
  // crop was auto-upgraded to the whole-region fetch and BOTH failed (nothing
  // renderable), one tap must re-arm both queries. Retrying the crop alone
  // would re-hit the known-broken endpoint while the recoverable full fetch
  // sat idle behind an already-satisfied `enabled`, stranding the user on the
  // overlay until the next background cycle.
  const retryOnScreenSource = () => {
    if (onScreenIsCrop) {
      void cropQuery.refetch();
      if (showFull && fullError) void fullRefetch();
      return;
    }
    void fullRefetch();
  };

  // Crop fetch failed with no data at all → auto-upgrade to the whole-region
  // fetch (cropUnavailable above). Full fetch failed while the crop is still
  // visible → revert to the crop view: the user keeps a working map, the chip
  // remains for a retry, and nothing strands them on a broken upgrade.
  // Both are render-phase state adjustments (the pattern the grid reset
  // below uses), not effects — the scope flip is a function of query state,
  // so deriving it at render keeps one source of truth and stays Compiler-
  // optimizable.
  const upgradeFailed = cropFirst && showFull && !!fullError && !fullData && !!cropResult;
  const [lastCropUnavailable, setLastCropUnavailable] = useState(cropUnavailable);
  if (lastCropUnavailable !== cropUnavailable) {
    setLastCropUnavailable(cropUnavailable);
    if (cropUnavailable) setShowFull(true);
  }
  const [lastUpgradeFailed, setLastUpgradeFailed] = useState(upgradeFailed);
  if (lastUpgradeFailed !== upgradeFailed) {
    setLastUpgradeFailed(upgradeFailed);
    if (upgradeFailed) setShowFull(false);
  }

  // A freshly parsed grid resets the timeline to step 0. Render-phase
  // adjustment on the grid identity (was: effect + synchronous setState).
  // The sentinel initial (undefined ≠ null grid) makes a cache-seeded first
  // render count as an arrival too, so the auto-inspect below fires on
  // every path the first grid can take.
  const [lastGrid, setLastGrid] = useState<RainGrid | null | undefined>(undefined);
  // Auto-inspect runs exactly once per mount — on the first grid arrival OR
  // the first sighting of a location, whichever happens LAST — opening the
  // readout on the user's own cell so the pane answers "is it raining HERE"
  // instead of only a territory-wide picture. Both orders happen in the
  // wild: a cache-seeded grid beats the geolocation prop, a slow GPS fix
  // beats a cold fetch. An explicit tap or a dismissal afterwards always
  // wins — later grid refreshes and location moves never re-open the chip
  // over a closed one. Dismissal spends the auto-inspect slot too (see
  // closeInspect): a tap+dismiss that happened before the location resolved
  // must not be answered by the chip re-opening itself on arrival.
  const [autoInspected, setAutoInspected] = useState(false);
  const locKey = userLocation ? `${userLocation.latitude},${userLocation.longitude}` : null;
  const [lastLocKey, setLastLocKey] = useState<string | null>(null);
  const tryAutoInspect = () => {
    if (autoInspected || inspectPoint) return;
    setAutoInspected(true);
    setInspectPoint({ lat: userLocation!.latitude, lon: userLocation!.longitude });
  };
  if (lastGrid !== grid) {
    setLastGrid(grid);
    if (stepCount > 0) setActiveStepIndex(0);
    if (grid && userLocation) tryAutoInspect();
  }
  if (locKey !== lastLocKey) {
    setLastLocKey(locKey);
    if (locKey && grid) tryAutoInspect();
  }

  useAutoplayStep(isPlaying, stepCount, () => {
    setActiveStepIndex((prevIndex) => (prevIndex + 1) % stepCount);
  });

  // Lock the map while rainfall grid data is still being fetched; unlock once
  // the CSV is parsed and the cells are on screen. This prevents the user from
  // panning/zooming a blank basemap that would mislead them about coverage.
  // Declared before the viewport effect below consumes mapRef — the compiler
  // flags lexical use-before-declaration even inside effect bodies.
  const { mapRef, handleMapRef } = useMapLockRef(!!activeResult && !blockingLoad);

  // The active extent as a stable string: a crop ⇄ whole-region switch
  // materially changes the bounds (11 km box ⇄ PRD domain) and the viewport
  // must follow, while per-refresh object identity churn on activeBounds
  // must not trigger refits. Rounded to the grid's 3-decimal cell precision.
  const prevBoundsKey = useRef('');
  const boundsKey = activeBounds
    ? [activeBounds.minLat, activeBounds.maxLat, activeBounds.minLon, activeBounds.maxLon]
        .map((v) => v.toFixed(3))
        .join(',')
    : '';

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const locKey = userLocation ? `${userLocation.latitude},${userLocation.longitude}` : null;
    const userChanged = locKey && locKey !== prevUserLoc.current;

    if (cropFirst) {
      // Crop-first frames whatever is on screen — the district box (even when
      // its grid came back empty) or the whole region after a scope switch —
      // so the view always matches the area the verdict is about.
      if (!viewportInit.current || userChanged || boundsKey !== prevBoundsKey.current) {
        if (activeBounds) {
          map.fitBounds(
            [[activeBounds.minLon, activeBounds.minLat], [activeBounds.maxLon, activeBounds.maxLat]],
            { padding: 50 },
          );
          viewportInit.current = true;
          prevBoundsKey.current = boundsKey;
          if (locKey) prevUserLoc.current = locKey;
        }
      }
      return;
    }

    // Full pane: never auto-fit on load. The map's default camera is already
    // the HK view at the working zoom (MapLibreMap center/zoom props), and
    // fitting activeBounds — the whole PRD domain here — yanked the user out
    // to the region-wide view on every open (the "auto zoom out on load"
    // report). The grid paints wherever the user is looking; panning is the
    // way to see the rest. Only a fresh/changed user location moves the
    // camera, and that is a pan to the working zoom, not a zoom-out.
    if (userChanged && userLocation) {
      map.setCenter([userLocation.longitude, userLocation.latitude]);
      map.setZoom(12);
      prevUserLoc.current = locKey;
      viewportInit.current = true;
    }
    // mapRef is a stable ref object from useMapLockRef — listed for the
    // exhaustive-deps check, never changes identity.
  }, [userLocation, activeBounds, boundsKey, cropFirst, mapRef]);

  // Slow-network chip: when the blocking load takes >10 s, surface a
  // "Slow connection" message above the determinate bar so the user knows
  // the spinner isn't stuck. Cleared when the load flips false (success
  // OR failure → error overlay / stale indicator takes over).
  const isSlow = useSlowFlag(blockingLoad);

  // Manual step selection (slider or label click) pauses autoplay, matching
  // the MSC map.
  const selectStep = useCallback((index: number) => {
    setActiveStepIndex(index);
    setIsPlaying(false);
  }, []);

  const handleMapClick = useCallback((lng: number, lat: number) => {
    setInspectPoint({ lat, lon: lng });
  }, []);
  const closeInspect = useCallback(() => {
    setInspectPoint(null);
    // Dismissal spends the auto-inspect slot: the chip must not re-open
    // itself when the location resolves after the user closed it.
    setAutoInspected(true);
  }, [setAutoInspected]);

  return (
    <div className="absolute inset-0 flex flex-col">
      {!blockingLoad && stepCount > 0 && (
        <NowcastTimelineBar
          stepTimes={stepTimes}
          activeStepIndex={activeStepIndex}
          isPlaying={isPlaying}
          onTogglePlay={() => setIsPlaying(!isPlaying)}
          onSelectStep={selectStep}
        />
      )}

      {/* Hidden test affordance: lets unit tests verify the grid shape flowing
          into the canvas layer without mounting a real MapLibre map. The shape
          here is the source of truth for the layer's data. */}
      {grid && (
        <div
          data-testid="rain-grid"
          data-rows={grid.rows}
          data-cols={grid.cols}
          data-step-count={grid.stepCount}
          data-active-step={activeStepIndex}
          data-min-lat={grid.cellLats[0]}
          data-min-lon={grid.cellLons[0]}
          data-cell-dlat={grid.cellLats.length >= 2 ? grid.cellLats[1] - grid.cellLats[0] : 0.018}
          data-cell-dlon={grid.cellLons.length >= 2 ? grid.cellLons[1] - grid.cellLons[0] : 0.0195}
          style={{ display: 'none' }}
        />
      )}

      {/* flex-1 = fills the remaining height after step controls; the parent
          uses absolute inset-0 to anchor to the outer rain-map-area in
          RainfallMap.tsx, which has explicit height (h-[min(70vh,800px)]
          min-h-[400px]). no-swipe yields touch events to MapLibre — but only
          once there is a map to touch: during a blocking load the area stays
          deck-swipeable, so a slow crop-fallback download can't trap the
          user on this slide. */}
      <div className={`rainfall-map-area relative flex-1 min-h-0 w-full bg-muted/20${blockingLoad ? '' : ' no-swipe'}`}>
        <MapTopRightControls
          time={updateTime ? formatString(t('nowcast.updated'), updateTime) : undefined}
          basemapIsDark={basemapIsDark}
          onToggleBasemap={toggleBasemap}
          onRefresh={() => retryOnScreenSource()}
          refreshDisabled={activeIsFetching}
          refreshSpinning={activeIsFetching}
        />
        {/* First load: spinner → determinate bar OR indeterminate animation.
            Crop-first sets no progress state while the KB crop loads, so this
            paints the plain spinner branch for it; the progress modes below
            belong to the whole-region download only. */}
        {blockingLoad && (
          <div className="absolute inset-0 z-1001 flex items-center justify-center bg-background/50 backdrop-blur-xs">
            {isSlow && <SlowChip />}
            {downloadProgress !== null ? (
              // Determinate: Content-Length was sent; we can show a real %.
              <div className="w-80 flex flex-col gap-1.5">
                <div className="flex justify-between text-sm">
                  <span>{t('nowcast.downloading')}</span>
                  <span className="tabular-nums">{downloadProgress}%</span>
                </div>
                <div className="h-2 bg-muted rounded-full overflow-hidden">
                  <div
                    className="h-full bg-primary rounded-full transition-all duration-300 ease-out"
                    style={{ width: `${downloadProgress}%` }}
                  />
                </div>
              </div>
            ) : bytesReceived !== null ? (
              // Indeterminate: Content-Length was missing (mobile/HTTP-2 edge).
              // Show a sliding stripe and the byte count so the user sees
              // the download is actually progressing.
              <div className="w-80 flex flex-col gap-1.5">
                <div className="flex justify-between text-sm">
                  <span>{t('nowcast.downloading')}</span>
                  <span className="tabular-nums">{(bytesReceived / 1024).toFixed(0)} KB</span>
                </div>
                <div className="relative h-2 bg-muted rounded-full overflow-hidden">
                  <div className="progress-indeterminate rounded-full" />
                </div>
              </div>
            ) : (
              // Before the first chunk arrives.
              <RefreshCw className="w-8 h-8 animate-spin text-primary" />
            )}
          </div>
        )}

        {/* Background refetch: thin bar at top of map. Always the whole-region
            download — the crop sets no progress state, and while it refreshes
            the map already shows data. */}
        {!blockingLoad && fullIsFetching && (downloadProgress !== null || bytesReceived !== null) && (
          <div className="absolute top-0 left-0 right-0 z-10 h-1 bg-muted/60 overflow-hidden">
            {downloadProgress !== null ? (
              <div
                className="h-full bg-primary transition-all duration-300 ease-out"
                style={{ width: `${downloadProgress}%` }}
              />
            ) : (
              <div className="progress-indeterminate h-full" />
            )}
          </div>
        )}

        {/* Full-screen error overlay ONLY when we have no data to show
            (initial fetch failed and there's no cache fallback). When we
            already have a rendered grid — i.e. the background refetch
            failed — we render a small pill instead so the map stays
            interactive instead of being trapped behind a blocking modal.
            Both follow the ACTIVE source: while the crop is on screen the
            crop query's state drives them, even mid whole-region download. */}
        {blockingError && (
          <MapErrorOverlay onRetry={() => retryOnScreenSource()} />
        )}

        {/* Stale-data indicator: previous fetch failed, current data is
            still on screen. */}
        {staleError && (
          <StaleErrorPill
            onRetry={() => retryOnScreenSource()}
            retryDisabled={activeIsFetching}
            retrySpinning={activeIsFetching}
          />
        )}

        <MapLibreMap
          center={[114.10, 22.40]}
          zoom={12}
          minZoom={minZoom}
          maxZoom={17}
          dark={basemapIsDark}
          interactive={!!activeResult && !blockingLoad}
          ariaLabel={t('nowcast.mapLabel')}
          marker={userLocation ? [userLocation.longitude, userLocation.latitude] : undefined}
          inspectMarker={inspectAnchor ? [inspectAnchor.lon, inspectAnchor.lat] : undefined}
          inspectCallout={
            inspectAnchor && inspection ? (
              <RainInspectCallout inspection={inspection} onClose={closeInspect} />
            ) : null
          }
          rainfall={rainfallGeoJson}
          onMap={handleMapRef}
          onMapClick={handleMapClick}
        />

        {!blockingLoad && (
          <MapLegend
            title={t('nowcast.legend')}
            bands={RAINFALL_BANDS.map(({ color, label }) => ({ color, label }))}
          />
        )}

        {/* Bottom-left stack: no-rain status + the scope toggle. The
            tap-to-inspect readout used to share this corner; it now floats
            above its on-map marker (MapLibreMap's inspect popup), leaving the
            corner to the two chips. The container owns the absolute placement
            so a dry district crop shows the verdict and the whole-region
            escape hatch stacked instead of fighting for the same corner. */}
        <div className="absolute bottom-4 left-4 z-400 flex flex-col items-start gap-2">

          {/* No-rain chip: valid data arrived but nothing is drawn — either
              the payload is dry (grid null) or every cell in the active step
              is under the 0.2 mm trace floor (empty feature collection).
              Without this, both cases render as a bare basemap that is
              impossible to tell apart from a fetch failure. Non-blocking,
              same pattern as the MSC map's no-precipitation chip. */}
          {!blockingLoad && activeResult && !staleError && (!grid || rainfallGeoJson?.features.length === 0) && (
            <div
              role="status"
              aria-live="polite"
              data-testid="no-rain-chip"
              className="flex items-center gap-2 text-xs bg-background/90 border border-border/60 rounded-md px-2.5 py-1.5 backdrop-blur-xs shadow-xs text-muted-foreground"
            >
              <CloudRain className="w-3.5 h-3.5 shrink-0" />
              <span>{grid ? t('nowcast.traceOnly') : t('nowcast.noRainDetected')}</span>
            </div>
          )}

          {/* Scope toggle (crop-first slide only). Kept visible under the
              error overlay too (it renders above it): switching to the whole
              region is also the escape hatch from a failed crop fetch. */}
          {cropFirst && !blockingLoad && (
            <MapScopeToggle showFull={showFull} onToggle={() => setShowFull((v) => !v)} />
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Scope toggle for the crop-first slide. The LABEL names the view the tap
 * switches to (destination naming: "Whole region" while nearby, "Nearby
 * view" while whole); the aria-label names the action. Chip styling matches
 * the map's other bottom-left chips, with the app's 44 px tap-target floor.
 */
function MapScopeToggle({ showFull, onToggle }: { showFull: boolean; onToggle: () => void }) {
  const { t } = useLanguage();
  const actionLabel = t(showFull ? 'nowcast.scopeShowNearby' : 'nowcast.scopeShowFull');
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={actionLabel}
      title={actionLabel}
      data-testid="map-scope-toggle"
      className="inline-flex min-h-11 items-center gap-2 text-xs bg-background/90 border border-border/60 rounded-md px-2.5 py-1.5 backdrop-blur-xs shadow-xs transition-colors hover:bg-muted/50 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
    >
      {showFull ? (
        <MapPinned className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      ) : (
        <Maximize2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      )}
      <span className="text-muted-foreground">
        {t(showFull ? 'nowcast.scopeNearby' : 'nowcast.scopeFull')}
      </span>
    </button>
  );
}

/**
 * Tap-to-inspect readout chip (RainfallMapInner only — the MSC map is a
 * raster with no cell grid in memory to inspect). Answers the question HK
 * users actually ask — "is it raining in Sha Tin / when does it start
 * THERE?" — instead of leaving only the territory-wide color bands: one
 * line of "district · rate · verdict", opened by tapping the map and
 * auto-opened on the user's own cell when the first grid lands.
 *
 * Placement: this chip is the CONTENT of the MapLibre popup anchored above
 * the inspect dot (MapLibreMap's inspectMarker/inspectCallout pair) — it
 * travels with the tapped position, and a new tap re-anchors it. The
 * inspection itself is computed in RainfallMapInner so the same object
 * gates the marker. The visible text is deliberately NOT a live region (a
 * minute-by-minute countdown would re-announce forever); a sr-only
 * role="status" twin carries only verdict-stable content, mirroring
 * RainStartStrip.
 */
function RainInspectCallout({ inspection, onClose }: {
  inspection: RainCellInspection;
  onClose: () => void;
}) {
  const { t } = useLanguage();

  const { district, rateMmPerHour, verdict } = inspection;
  const rate = formatString(t('nowcast.inspectRate'), rateMmPerHour.toFixed(1));

  let verdictText: string | null = null;
  let srStatus: string;
  if (verdict?.status === 'raining-now') {
    verdictText = t('rainstart.now');
    srStatus = verdictText;
  } else if (verdict?.status === 'rain-expected') {
    verdictText = formatString(t('rainstart.inMinutes'), verdict.startsInMinutes ?? 0);
    srStatus = t('nowcast.inspectRainExpectedSr');
  } else if (verdict) {
    // no-rain, scoped to the grid's own (≈2 h) horizon, not a vague "soon".
    verdictText = formatString(
      t('nowcast.inspectNoRain'),
      formatString(t('rainstart.horizon'), verdict.horizonHours),
    );
    srStatus = verdictText;
  } else {
    // Stale grid (every window closed): rate only, no time claim.
    srStatus = '';
  }

  const srText = [district, rate, srStatus].filter(Boolean).join(', ');

  return (
    <div
      data-testid="rain-inspect"
      className="flex items-center gap-1.5 text-xs bg-background/90 border border-border/60 rounded-md px-2.5 py-1.5 backdrop-blur-xs shadow-xs"
    >
      {verdict?.status === 'raining-now' ? (
        <Umbrella className="w-3.5 h-3.5 shrink-0 text-weather-rain" aria-hidden="true" />
      ) : (
        <CloudRain className="w-3.5 h-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
      )}
      {/* Two stacked lines that answer the two questions in order — "where /
          how heavy" on line one, "when" on line two — instead of one run-on
          strip that mid-word-wraps wherever the 320px bubble happens to cut.
          min-w-0 lets this middle flex child shrink; line one is nowrap (a
          district · rate pair never wraps), the verdict line may wrap. */}
      <span className="min-w-0 leading-snug text-foreground/90">
        <span className="block whitespace-nowrap">
          {district && <span className="font-semibold">{district}</span>}
          {district && <span className="text-muted-foreground/60"> · </span>}
          {rate}
        </span>
        {verdictText && <span className="block">{verdictText}</span>}
      </span>
      <button
        type="button"
        onClick={onClose}
        aria-label={t('nowcast.inspectClose')}
        title={t('nowcast.inspectClose')}
        className="ml-0.5 inline-flex shrink-0 items-center justify-center min-h-11 min-w-11 p-1 -m-1 rounded text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
      >
        <X className="w-3.5 h-3.5" aria-hidden="true" />
      </button>
      {/* Verdict-stable twin for screen readers (see component comment). */}
      <span role="status" className="sr-only">
        {srText}
      </span>
    </div>
  );
}
