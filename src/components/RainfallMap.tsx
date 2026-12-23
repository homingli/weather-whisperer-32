import { lazy, Suspense, useState, useEffect, useMemo, useRef } from 'react';
import { CloudRain, RefreshCw } from 'lucide-react';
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
 *  header and "Load Map" prompt render as usual and only RainfallMapInner
 *  waits. See useMapMountGate for the desktop viewport gate.
 *
 *  `cropFirst` (mobile deck slide) skips the "Load Map" prompt entirely: the
 *  default view there is the KB-sized district crop, not the ~sparse 2.7 MB
 *  domain, so the size-based opt-in no longer applies — the inner renders as
 *  soon as the slide is approached and manages its own loading/fallback
 *  states. The full cache read stays: it makes the whole-region upgrade
 *  instant within the TTL. */
export const RainfallMap = ({ userLocation, mount = true, cropFirst = false }: { userLocation?: UserLocation; mount?: boolean; cropFirst?: boolean }) => {
  // Sync cache read at mount: when the 15-min localStorage cache is fresh we
  // skip the "Load Map" prompt entirely and hand the cached sparse rows
  // straight to RainfallMapInner so the first render shows the parsed grid
  // with no network round-trip. Cache read is synchronous and ~50-100 ms at
  // worst (v3 reads small rain-only rows — no 58k-line CSV re-parse),
  // acceptable for a one-time mount cost.
  const initialNowcast = useMemo(() => readNowcastCache(), []);
  const [isLoaded, setIsLoaded] = useState(initialNowcast !== null);
  const { t } = useLanguage();

  // Preload the lazy chunk in parallel with the React tree render when we
  // already know the user wants the map (fresh cache hit). By the time
  // Suspense mounts the inner, the chunk is usually already in memory and
  // the LoadingShell fallback never paints.
  useEffect(() => {
    if (initialNowcast) {
      void import('./RainfallMapInner');
    }
  }, [initialNowcast]);

  // Read `isLoaded` as "the user wants the map" and `ready` as "its slot is
  // worth a WebGL context now": the chunk warm-up above still runs on a
  // fresh cache, so the gate opens onto a loaded chunk.
  const areaRef = useRef<HTMLDivElement>(null);
  const gate = useMapMountGate(mount, areaRef);
  // A "Load Map" tap is an explicit request and must never be answered with
  // the empty placeholder. Keyboard and screen-reader navigation can activate
  // the button on the off-screen slide before any deck transition opened the
  // gate.
  const [requested, setRequested] = useState(false);
  const ready = gate || requested;
  // Crop-first has no size-based opt-in: the KB crop auto-arrives with the
  // banner's query, so the prompt (and its "~2.7MB" copy) would misdescribe
  // the cost. Only the full-domain-first desktop/mobile-prompt path gates.
  const promptGated = !cropFirst && !isLoaded;
  // The shell's no-swipe is prompt-era only. Crop-first must never carry it
  // here — not even on a cache hit: Swiper's noSwipingSelector matches
  // ANCESTORS, so a shell-level class would defeat the inner's deliberate
  // swipeable-during-load window (the live inner applies no-swipe itself
  // once there is a map to touch).
  const shellNoSwipe = !cropFirst && isLoaded;

  return (
    <div className="editorial-card overflow-hidden">
      <div className="px-6 py-4 border-b border-border/50 flex items-baseline justify-between gap-4">
        <h2 className="kicker text-muted-foreground font-display leading-6">{t('nowcast.title')}</h2>
        <span className="kicker text-muted-foreground/60">{t('nowcast.stayOrGo')}</span>
      </div>

      <div
        ref={areaRef}
        className={`rainfall-map-area relative h-[min(70vh,800px)] min-h-[400px] w-full bg-muted/20${shellNoSwipe ? ' no-swipe' : ''}`}
      >
        {promptGated ? (
          <div className="absolute inset-0 z-1000 flex flex-col items-center justify-center bg-background/85 pointer-events-none">
            <CloudRain className="w-12 h-12 text-primary mb-4 opacity-80" />
            <h3 className="text-xl font-semibold mb-2">{t('nowcast.view')}</h3>
            <p className="text-muted-foreground mb-6 text-center max-w-lg">
              {t('nowcast.desc')}
            </p>
            <button
              type="button"
              onClick={() => {
                setIsLoaded(true);
                setRequested(true);
              }}
              className="px-6 py-2.5 bg-primary text-primary-foreground rounded-md hover:bg-primary/90 transition-colors shadow-xs font-medium pointer-events-auto"
            >
              {t('nowcast.load')}
            </button>
          </div>
        ) : !ready ? (
          <div className="absolute inset-0 bg-muted/20" aria-hidden="true" />
        ) : (
          <ChunkErrorBoundary logLabel="RainfallMap chunk load failed">
            <Suspense fallback={<LoadingShell />}>
              <RainfallMapInner userLocation={userLocation} initialNowcast={initialNowcast} cropFirst={cropFirst} />
            </Suspense>
          </ChunkErrorBoundary>
        )}
      </div>
    </div>
  );
};
