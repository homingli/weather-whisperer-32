import { lazy, Suspense, useEffect, useMemo, useRef } from 'react';
import { RefreshCw } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useMapMountGate } from '@/hooks/useMapMountGate';
import { readNowcastCache } from '@/lib/nowcastCache';
import { ChunkErrorBoundary } from './ChunkErrorBoundary';
import type { UserLocation } from './NowcastMapShared';

// MapLibre + the entire rainfall parsing pipeline are split
// into a separate chunk so the map bundle is only fetched
// once the user explicitly opts into viewing the nowcast map.
const RainfallMapInner = lazy(() => import('./RainfallMapInner'));

const LoadingShell = () => {
  const { t } = useLanguage();
  return (
    <div className="rainfall-map-area relative h-full min-h-[400px] w-full bg-muted/20 flex items-center justify-center">
      <div className="flex items-center gap-3 text-sm text-muted-foreground">
        <RefreshCw className="w-5 h-5 animate-spin text-primary" />
        <span>{t('nowcast.downloading')}</span>
      </div>
    </div>
  );
};

/** `mount` (default true) is Index's mobile-deck gate: while false the card,
 *  header and placeholder render as usual and only RainfallMapInner waits.
 *  See useMapMountGate for the desktop viewport gate.
 *
 *  There is NO "Load Map" prompt (user decision 2026-12-25): the map
 *  auto-loads, mirroring the MSC map. The old prompt gated a ~2.7 MB raw
 *  CSV; the function now streams only value>0 rows (KB-sized when dry), the
 *  15-min localStorage cache makes repeat opens instant, the HEAD probe
 *  skips unchanged downloads, and a failed refresh degrades to the stale
 *  pill over the seeded (bounded-stale) snapshot instead of a blocking
 *  error. */
export const RainfallMap = ({ userLocation, mount = true }: { userLocation?: UserLocation; mount?: boolean }) => {
  const { t } = useLanguage();
  // Sync cache read at mount: hand the sparse rows straight to
  // RainfallMapInner as React Query initialData so a fresh (≤15-min) cache
  // paints the parsed grid with no network round-trip, and an expired one
  // still seeds real data (allowStale) so a failed refresh degrades to the
  // stale pill instead of a blocking error overlay. Cache read is
  // synchronous and ~50-100 ms at worst (v3 reads small rain-only rows — no
  // 58k-line CSV re-parse), acceptable for a one-time mount cost.
  const initialNowcast = useMemo(() => readNowcastCache({ allowStale: true }), []);

  // Preload the lazy chunk in parallel with the React tree render: by the
  // time the mount gate opens the gate onto Suspense, the chunk is usually
  // already in memory and the LoadingShell fallback never paints.
  useEffect(() => {
    void import('./RainfallMapInner');
  }, []);

  // Read `ready` as "the map's slot is worth a WebGL context now" (deck
  // approach on mobile, viewport proximity on desktop).
  const areaRef = useRef<HTMLDivElement>(null);
  const ready = useMapMountGate(mount, areaRef);

  return (
    <div className="editorial-card overflow-hidden">
      <div className="px-6 py-4 border-b border-border/50 flex items-baseline justify-between gap-4">
        <h2 className="kicker text-muted-foreground font-display leading-6">{t('nowcast.title')}</h2>
        <span className="kicker text-muted-foreground/60">{t('nowcast.stayOrGo')}</span>
      </div>

      {/* The shell never applies no-swipe itself: Swiper's noSwipingSelector
          matches ANCESTORS, so a shell-level class would defeat the inner's
          deliberate swipeable-during-load window (the live inner applies
          no-swipe itself once there is a map to touch). */}
      <div
        ref={areaRef}
        className="rainfall-map-area relative h-[min(70vh,800px)] min-h-[400px] w-full bg-muted/20"
      >
        {ready ? (
          <ChunkErrorBoundary logLabel="RainfallMap chunk load failed">
            <Suspense fallback={<LoadingShell />}>
              <RainfallMapInner userLocation={userLocation} initialNowcast={initialNowcast} />
            </Suspense>
          </ChunkErrorBoundary>
        ) : (
          <div className="absolute inset-0 bg-muted/20" aria-hidden="true" />
        )}
      </div>
    </div>
  );
};
