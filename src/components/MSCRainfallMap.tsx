import { lazy, Suspense, useRef } from 'react';
import { CloudRain } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useMapMountGate } from '@/hooks/useMapMountGate';
import { ChunkErrorBoundary } from './ChunkErrorBoundary';
import type { UserLocation } from './NowcastMapShared';

// The MSC map pulls MapLibre into the lazy chunk so the map bundle is only fetched
// when the nowcast map renders. Unlike the HKO map there is NO "Load Map"
// prompt: MSC serves small cached WMS tiles (not a 2.7 MB CSV), so MSC
// auto-loads without a tap (user decision 2026-08-07, FR-001). It still waits
// for its slot to be approached — the same mount gate as RainfallMap
// (useMapMountGate) — so an off-screen map costs nothing at start-up.
const MSCRainfallMapInner = lazy(() => import('./MSCRainfallMapInner'));

const LoadingShell = () => {
  const { t } = useLanguage();
  return (
    <div className="rainfall-map-area relative h-full min-h-[400px] w-full bg-muted/20 flex items-center justify-center">
      <div className="flex items-center gap-3 text-sm text-muted-foreground">
        <CloudRain className="w-5 h-5 animate-pulse text-primary" />
        <span>{t('nowcast.downloading')}</span>
      </div>
    </div>
  );
};

/** `mount` (default true) is Index's mobile-deck gate: while false the card
 *  and header render as usual and only MSCRainfallMapInner waits. */
export const MSCRainfallMap = ({ userLocation, mount = true }: { userLocation?: UserLocation; mount?: boolean }) => {
  const { t } = useLanguage();
  const areaRef = useRef<HTMLDivElement>(null);
  const ready = useMapMountGate(mount, areaRef);

  return (
    <div className="editorial-card overflow-hidden">
      <div className="px-6 py-4 border-b border-border/50 flex items-baseline justify-between gap-4">
        <h2 className="kicker text-muted-foreground font-display leading-6">{t('nowcast.title')}</h2>
        <span className="kicker text-muted-foreground/60">{t('nowcast.stayOrGo')}</span>
      </div>

      <div
        ref={areaRef}
        className="rainfall-map-area relative h-[min(70vh,800px)] min-h-[400px] w-full bg-muted/20 no-swipe"
      >
        {ready ? (
          <ChunkErrorBoundary logLabel="MSC map chunk load failed">
            <Suspense fallback={<LoadingShell />}>
              <MSCRainfallMapInner userLocation={userLocation} />
            </Suspense>
          </ChunkErrorBoundary>
        ) : (
          <div className="absolute inset-0 bg-muted/20" aria-hidden="true" />
        )}
      </div>
    </div>
  );
};
