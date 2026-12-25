# Local storage and caching

The application persists the following to `localStorage`:
- `weather-default-city`: the last selected GeoLocation
- `weather-recent-cities`: up to 3 recent cities (capped, MRU)
- `weather-language`: user language preference (`'en' | 'tc'`)
- `theme-mode`: user theme preference (`'light' | 'dark' | 'auto'`)
- `theme-resolved`: last theme `ThemeProvider` resolved (`'dark' | 'light'`), written on every resolve. Read by the pre-paint script in `index.html`, which applies the class before first paint — the provider's passive effect would otherwise leave a dark session on a light page until React runs. `auto` sessions start on this value until the sun-based evaluation corrects it.
- `weather-last-known-v2`: schema-versioned plain JSON envelope of the last successful weather fetch (`LastKnownEnvelope`). Read synchronously at mount as the cold-start seed; cleared on city switch; overwritten on every successful fetch (skipped during shared-link visits).
- `weather-rq-cache-v1`: React Query cache persisted via `@tanstack/query-persist-client-core` (512 KB cap, 30-min `maxAge`, `buster: 'v1'`). Bridges page reloads without triggering a cold-fetch spinner.
- `weather-units`: preferred unit system, `'metric'` (default: °C / km/h / mm) or `'us'` (°F / mph / in). Read at `UnitsContext` mount, written on toggle.
- `weather-font-size`: UI text scale (`'small' | 'medium'` (default) `| 'large'`), applied as a percentage root font-size. Read at `FontSizeContext` mount, written on change.
- `weather-nowcast-cache-v2`: schema-versioned (`v3`), LZString-compressed sparse rain-only `CellRow[]` snapshot of the HKO gridded rainfall nowcast. Read at the map shell's mount to seed the query's `initialData`: fresh (≤ 15-min TTL) paints the map with no network round-trip; expired within `NOWCAST_STALE_FALLBACK_MAX_MS` (2 h) still seeds real data (marked stale via `cachedAt`), so a failed refresh degrades to the stale pill instead of a blocking error. Rows handed to the map carry the cache's write time (`cachedAt`), which stamps the query's freshness anchor — a map mounted long after the read probes on mount instead of treating the snapshot as fresh. Only the mounted map keeps the cache fresh (`HEAD` probe → `touchNowcastCache`); a session that never approaches the map lets it lapse, so the next start refetches.
- `weather-egg-holiday-toast`: `yyyy-MM-dd` date string of the last HK public holiday that triggered the confetti toast (at most once per holiday).

Persisted React Query entries include the weather payload, local nowcast crop, and the holiday list (`['holidays', 'HK', year]`, `staleTime: Infinity` — the data is immutable per year, so it refetches at most once per persistence window; failures fall back to a bundled snapshot).

Cache strategy is a multi-tier design:

1. **`localStorage` last-known snapshot + React Query persister.** Synchronous JSON seed at mount (`weather-last-known-v2`), cleared on city switch, paired with `@tanstack/query-persist-client-core` (`weather-rq-cache-v1`) so tab reloads reuse fresh query state.
2. **React Query.** Per-tab in-memory, the single source of truth at runtime. Effective TTLs — Open-Meteo 5 min (`STALE_TIME_MS`), HKO 1 min (`HKO_WARNINGS_TTL_MS`), district nowcast crop 15 min (`NOWCAST_CACHE_TTL_MS`), nowcast map 15 min (same `NOWCAST_CACHE_TTL_MS`) — collapse to 1 min (`REFETCH_ON_FAILURE_MS`) when any source has failed.
3. **Workbox service worker (web PWA only).** Cross-session runtime caching across five buckets: `api-cache` (NetworkFirst, 50 / 24h), `msc-tile-cache` (StaleWhileRevalidate, 200 / 1h), `carto-basemap-cache` (CacheFirst, 300 / 7d), `hko-proxy-cache` (StaleWhileRevalidate, 50 / 30min), and `aqhi-proxy-cache` (NetworkFirst, 10 / 1h). `/api/nowcast?mode=full` is deliberately excluded from service-worker caching (locked by `src/lib/nowcastSwRoute.test.ts`) so nowcast refreshes always receive live data instead of serving one cycle behind. Native Capacitor builds (`CAPACITOR_BUILD=1`) emit a `selfDestroying` worker and run no service worker.

All icon assets (app icons, favicon, map marker, 21 HKO warning GIFs) are locally hosted under `public/icons/`. No external CDN dependencies. The manifest lists the 512 icon once (`any maskable`), so the service worker precache downloads it once.
