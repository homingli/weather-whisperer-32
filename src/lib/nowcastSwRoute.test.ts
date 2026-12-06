import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The service worker must never intercept the rain map's nowcast GET.
 *
 * A StaleWhileRevalidate route on /api/nowcast?mode=full used to answer the
 * page from cache and revalidate only for the NEXT request, so every app
 * fetch — the "Refresh gridded nowcast" button and the 15-min background
 * refetch alike — showed data one fetch cycle (~15 min) behind HKO and
 * needed two refresh clicks to catch up. The route was removed (see the
 * comment in vite.config.ts); freshness now comes from the HEAD probe +
 * localStorage initialData, and offline GETs fail into the map's error UI.
 *
 * A nowcast is useless when stale. This test locks that decision by
 * scanning the workbox runtimeCaching entries in vite.config.ts: no route
 * may match the same-origin nowcast endpoint or the HKO source file behind
 * it. (Text-scan rather than importing the config because the import chain
 * pulls in every Vite plugin; the runtimeCaching entries are declarative
 * text, so the scan is exact for the property that matters.)
 */

// Resolve from the repo root — the vmThreads pool gives import.meta.url a
// non-file scheme, but vitest always runs with cwd at the repo root.
const config = readFileSync(join(process.cwd(), 'vite.config.ts'), 'utf8');

// Each runtimeCaching entry starts at its `urlPattern:`; splitting on that
// marker makes every chunk after the first exactly one route object (the
// next urlPattern ends it). Chunk 0 is everything before the first route —
// dev proxy block, manifest, etc. — and is not a SW route. Backslashes are
// stripped before matching because every route in this file declares its
// pattern as a regex literal (`urlPattern: /\/hko-data\/.*/i`) — the
// escapes would otherwise hide a re-added `\/api\/nowcast` route from the
// plain substring check.
const swRouteChunks = config
  .split('urlPattern:')
  .slice(1)
  .map((chunk) => chunk.replace(/\\/g, ''));

// The same-origin endpoint the web app fetches, and the HKO file the dev
// proxy / native builds target — either appearing in a route would put
// nowcast bytes in a SW cache.
const NOWCAST_MARKERS = ['/api/nowcast', 'Gridded_rainfall_nowcast'];

// The only routes the SW config may declare, identified by a substring of
// their urlPattern that survives backslash-stripping. Literal-marker scans
// alone are evadable: a broad pattern like /\/api\/.*/i SW-caches the
// nowcast GET without ever containing its path. The whitelist closes that
// hole — a new route must be added here, forcing a conscious check that it
// cannot match the nowcast GET before it can ship.
const KNOWN_ROUTE_MARKERS = [
  'open-meteo.com', // api-cache (Open-Meteo, geocoding)
  'data.weather.gov.hk', // api-cache (direct HKO fetches)
  'nominatim.openstreetmap.org', // api-cache (geocoding search)
  'geo.weather.gc.ca', // msc-tile-cache (MSC GeoMet WMS tiles)
  'basemaps.cartocdn.com', // carto-basemap-cache (basemap tiles)
  '/hko-data/', // hko-proxy-cache (legacy HKO proxy path)
  '/aqhi-rss/', // aqhi-proxy-cache (EPD AQHI RSS)
];

describe('service worker routes', () => {
  it('vite.config.ts declares runtimeCaching routes (sanity: the scan sees them)', () => {
    expect(swRouteChunks.length).toBeGreaterThanOrEqual(4);
    expect(config).toContain('runtimeCaching');
  });

  it('never intercepts the gridded rainfall nowcast GET', () => {
    for (const chunk of swRouteChunks) {
      for (const marker of NOWCAST_MARKERS) {
        expect(chunk, `a runtimeCaching route references ${marker} — SW-cached nowcast data is one fetch cycle stale by design (see vite.config.ts comment)`).not.toContain(marker);
      }
    }
  });

  it('declares only known nowcast-safe routes (no broad evasive patterns)', () => {
    for (const chunk of swRouteChunks) {
      const known = KNOWN_ROUTE_MARKERS.some((marker) => chunk.includes(marker));
      expect(
        known,
        `unrecognized runtimeCaching route (starts: ${chunk.trimStart().slice(0, 60)}…) — a broad urlPattern can match the nowcast GET without naming it. Add the route's marker to KNOWN_ROUTE_MARKERS only after verifying it cannot match the nowcast GET; never SW-cache a nowcast (see vite.config.ts anchor comment)`,
      ).toBe(true);
    }
  });
});
