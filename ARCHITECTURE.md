# Architecture

## Data flow diagram

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                              USER LOCATION                                   │
└───────────────────────────────┬─────────────────────────────────────────────┘
                                │
                                ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│         localStorage last-known snapshot (synchronous cold-start seed)       │
│                                                                             │
│   Key: 'weather-last-known-v2' (schema-versioned)                          │
│   Envelope: { v, cityId, lang, fetchedAt, data }                           │
│   Cleared on city switch; overwritten on every successful fetch.           │
└───────────────────────────────┬─────────────────────────────────────────────┘
                                │ initialData (forced stale, refs the in-memory
                                │ queryKey but reads localStorage synchronously
                                ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                    weather-manager.ts (orchestrator)                         │
│                                                                             │
│   ┌─────────────────────────────────────────────────────────────────────┐   │
│   │  isInHongKong(lat, lon)                                             │   │
│   │  ├─ false → Open-Meteo only                                         │   │
│   │  └─ true  → Promise.all([Open-Meteo, HKO]) → merge                 │   │
│   └─────────────────────────────────────────────────────────────────────┘   │
│                                                                             │
│   Populates WeatherData.sources: { om, hko } per-source { ok, cachedAt,    │
│   ttlMs, isExpired }. Sets fallbackSource ('HKO' | 'partial' | undefined). │
│   Writes to localStorage on any successful fetch.                          │
└───────────────────────────────┬─────────────────────────────────────────────┘
                                │
                ┌───────────────┴───────────────┐
                ▼                               ▼
┌───────────────────────────┐   ┌───────────────────────────────────────────┐
│     Open-Meteo API        │   │         HKO API                           │
│  (api.open-meteo.com)    │   │    (data.weather.gov.hk)                  │
│                           │   │                                           │
│  • Current weather       │   │  • 9-day forecast (daily)                 │
│  • Hourly forecast       │   │  • Current conditions                     │
│  • 15-min precipitation  │   │  • Warning signals (warnsum)              │
│  • WMO weather codes     │   │  • Warning details (warninfo)             │
│  • Wind gusts & UV max   │   │  • EPD AQHI RSS (/aqhi-rss/*)             │
│  (Sunrise/sunset local   │   │  • Nowcast CSV (/api/nowcast crop & full) │
│   via solar-times.ts)    │   │  • /hko-data/* (Vite dev / Vercel prod)   │
└───────────────────────────┘   └───────────────────────────────────────────┘
                │                               │
                └───────────────┬───────────────┘
                                │ merge
                                ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                         React Query (in-memory)                              │
│                                                                             │
│   Query Key: ['weather-unified', language, lat, lon]                        │
│                                                                             │
│   ┌──────────────────────────────┐  ┌────────────────────────────────────┐ │
│   │  Per-source TTL via sources  │  │  Retry: 1 (2 total attempts)       │ │
│   │  OM: 5min (current/hourly)   │  │  exponential backoff: 1s → 2s     │ │
│   │  HKO: 1min (warnings)        │  │                                    │ │
│   │  collapses to 1min on failure│  │                                    │ │
│   └──────────────────────────────┘  └────────────────────────────────────┘ │
│                                                                             │
│   Hook augmentation: when query.error && query.data, sets                  │
│   fallbackSource: 'cache' (data was the cold-start seed).                  │
└───────────────────────────────┬─────────────────────────────────────────────┘
                                │
                                ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                       Service Worker (cross-session)                         │
│                                                                             │
│   Workbox runtime caching (web PWA) — five buckets, per-rule strategy/TTL:  │
│   • 'api-cache' NetworkFirst 24h: api.open-meteo.com, geocoding-api.        │
│     open-meteo.com, data.weather.gov.hk, nominatim.openstreetmap.org        │
│   • 'msc-tile-cache' SWR 1h: geo.weather.gc.ca (MSC nowcast tiles)          │
│   • 'carto-basemap-cache' CacheFirst 7d: basemaps.cartocdn.com              │
│   • 'hko-proxy-cache' SWR 30min: /hko-data/* (local-origin proxy)           │
│   • 'aqhi-proxy-cache' NetworkFirst 1h: /aqhi-rss/* (local-origin proxy)    │
│   (/api/nowcast?mode=full is excluded so refreshes never serve stale data.) │
│   (Native Capacitor builds set selfDestroying SW and run no worker.)        │
│                                                                             │
│   ┌──────────────────┐  ┌──────────────────────────────────────────────┐   │
│   │ Online: network  │  │  Offline: replay cached response              │   │
│   │ wins (fresh)     │  │  (survives tab close, not SW update)        │   │
│   └──────────────────┘  └──────────────────────────────────────────────┘   │
└───────────────────────────────┬─────────────────────────────────────────────┘
                                │
                                ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                           UI Components                                      │
│                                                                             │
│   ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  │
│   │CurrentWeather│  │HourlyForecast│  │DailyForecast │  │WeatherAlerts │  │
│   └──────────────┘  └──────────────┘  └──────────────┘  └──────────────┘  │
│                                                                             │
│   ┌──────────────┐  ┌──────────────┐  ┌───────────────────────────────┐    │
│   │  RainfallMap │  │  SettingsMenu│  │       WeatherBanners          │    │
│   │  (separate   │  │  (language,  │  │  'HKO' (legacy, amber)        │    │
│   │   query)     │  │   theme,     │  │  'partial' (amber, source name) │  │
│   └──────────────┘  │   city)      │  │  'cache'   (red, timestamp,    │    │
│                     └──────────────┘  │   refetch button)             │    │
│                                      └───────────────────────────────┘    │
└───────────────────────────────┬─────────────────────────────────────────────┘
                                │
                                ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                        localStorage (prefs + cold-start seed)                │
│                                                                             │
│   weather-language · theme-mode · theme-resolved · weather-units ·          │
│   weather-font-size · weather-default-city · weather-recent-cities ·        │
│   weather-last-known-v2 · weather-rq-cache-v1 · weather-nowcast-cache-v2 ·  │
│   weather-egg-holiday-toast                                                 │
└─────────────────────────────────────────────────────────────────────────────┘
```

**Key caching layers (innermost → outermost, read top-down on cold load):**
1. **localStorage last-known snapshot.** Schema-versioned envelope at `weather-last-known-v2`. Read synchronously at mount, used as React Query `initialData` with `initialDataUpdatedAt: 0` so the background fetch fires immediately. Cleared on city switch; overwritten on every successful fetch.
2. **React Query persister.** Full QueryClient serialized to localStorage via `@tanstack/query-persist-client-core` (key: `weather-rq-cache-v1`, 512 KB cap). Kicks in on tab reload to avoid the post-reload FetchingStatus flash.
3. **React Query.** Per-tab in-memory, the single source of truth at runtime. `staleTime` and `refetchInterval` collapse to 1 min when any source has failed. The hook augments cached-but-failed data with `fallbackSource: 'cache'`.
4. **Service worker.** Workbox runtime caching across five buckets on web (handlers and TTLs per rule; see Service worker section). Native Capacitor builds emit a `selfDestroying` worker and run no SW. Survives tab close; not a service worker update.
5. **Browser cache.** HTTP-level `Cache-Control`, where the origin sends it.
6. **localStorage user prefs.** Language, theme, default city, recent cities.

## Overview
Weather Whisperer is a weather dashboard built with React and TypeScript. It uses two data sources: Open-Meteo for global coverage, and the Hong Kong Observatory (HKO) API for granular local data when the location is in Hong Kong or the Pearl River Delta.

## Technology stack
- **Framework**: React 19
- **Build Tool**: Vite 7
- **Language**: TypeScript 7
- **Data fetching and caching**: TanStack React Query 5 (sole owner of TTL, dedup, and refetch intervals; no app-level API cache layer)
- **Styling**: Tailwind CSS 4 (via `@tailwindcss/postcss`), custom CSS animations (`index.css`), `clsx` + `tailwind-merge`
- **UI Components**: shadcn-ui (Radix UI primitives)
- **Charts**: Recharts 3 (Hourly and Daily visualizations)
- **Map**: MapLibre GL JS (CARTO vector/raster basemap, HKO GeoJSON rainfall layer, MSC WMS raster layer)
- **Swiper**: Swiper 14 (horizontal carousels for forecast cards and quiet-shelf chips)
- **Routing**: React Router 7
- **Date and time**: `date-fns` 4
- **Icons**: Lucide React
- **PWA**: `vite-plugin-pwa` with Workbox runtime caching on web (`selfDestroying` in Capacitor builds).

## Project structure
- `src/components/`: Reusable React components
  - `ui/`: shadcn-ui primitives in use: `button`, `dialog`, `dropdown-menu`, `input`, `skeleton`, `sonner`, `textarea`
  - `ChunkErrorBoundary.tsx`: error boundary catching lazy-chunk load failures around map components
  - `CurrentWeather.tsx`: hero card layout orchestrator. Resolves the attention/quiet state that routes each metric between the full-widget grid and the compact quiet shelf, then composes the pieces below (sun-cycle strip, headline + temperature, temperature caption, stat widgets)
  - `SunCycleProgress.tsx`: sun-cycle strip above the hero numeral — the active day/night phase bar with the time left until it ends (next sunrise/sunset). Reads the shared `useMinuteTick` store, so its countdown flips on the same wall clock as `LocalClock`
  - `CurrentWeatherHero.tsx`: headline icon + label (HKO or WMO path, picked by the `headline` discriminator) and the formatted actual + apparent temperature
  - `TempSummary.tsx`: the muted caption under the hero — today's low → high and the next-3-hour trend
  - `AqhiChip.tsx` / `UvChip.tsx`: color-coded stat chips; the band tables live in `src/lib/weatherBands.ts` (`uvBandFor`, `aqhiBandFor`) so the quiet shelf and the chips resolve the same band
  - `QuietShelf.tsx`: compact rows for metrics below their attention thresholds (`QUIET` in `constants.ts`)
  - `PrecipBar.tsx` / `HumidityBar.tsx` / `WindCompass.tsx`: rainfall-band bar (shared `RAINFALL_COLORS`), humidity bar, wind speed + compass point
  - `CitySearch.tsx`: city search input — debounced Open-Meteo geocoding autocomplete plus a "use my location" button (`useLocateCity`)
  - `HourlyForecast.tsx`: Interactive 8-hour line chart (temperature & precipitation); strong-gust shading bands (`STRONG_WIND_GUST_KMH`), locally computed sun-event `ReferenceLine` markers (`☀︎`/`☾`), `ShareForecastButton`, and empty-forecast unavailable card
  - `DailyForecast.tsx`: 7-day forecast with min/max bounds, gust/UV tooltips, and `ShareForecastButton`
  - `ShareForecastButton.tsx`: share icon in both the daily and hourly forecast card headers. Builds a chat-friendly message (emoji condition, temps, rain chance, shared-location deep link) via `buildForecastShareText` / `buildHourlyForecastShareText`, then hands it to the Web Share API; falls back to clipboard copy + toast when `navigator.share` is unavailable or fails (share-sheet dismissal is silent).
  - `AtAGlance.tsx`: at-a-glance strip between hero and daily forecast — one day group per day (today + tomorrow: low→high range, rain ≥20 %; wind intentionally omitted, it lives on the daily cards), sharing a line when they fit and wrapping per day when they don't. Two kinds of controls share the row: each day's temperature group is a button with a full-sentence `aria-label` whose activation calls `onReveal` (scroll to / advance to the daily forecast), and each rain chip is its own button calling `onRevealNowcast` (jump to the nowcast pane — deck slide 3 on mobile, section scroll on desktop; degrades to static text when the city is outside nowcast coverage). No chevron — the strip reads as two plain controls.
  - `RainStartBanner.tsx`: thin "when will it rain?" strip above the at-a-glance row (both layouts). Merges `WeatherData.minutely` (Open-Meteo, city-scale) with the district-accurate HKO `RainGrid` — preferring the KB-sized crop auto-loaded into `['hkoLocalRainNowcast', lat, lon]` (`useNowcastAutoLoad` / `nowcastLocal.ts`) and falling back to the full-domain `['hkoGriddedRainfallNowcast']` cache once the rain map has mounted (the mount gate defers that until the card is approached, so a fresh-cache start runs on the crop or Open-Meteo until then). Both subscriptions are read-only (`enabled: false`); minute-tick re-render keeps "in ~N min" phrasing current; renders only for rain-expected / raining-now verdicts (a no-rain verdict or missing series hides the strip). Merge logic lives in `src/lib/rain-start.ts`.
  - `FeedbackDialog.tsx`: in-app feedback form (HML-44). POSTs to the `/api/feedback` Vercel function, which files it as a Linear issue; send is gated on connectivity and "Copy details" stays as the universal fallback. Client helpers: `src/lib/feedback.ts`, `src/lib/feedback-diagnostics.ts`.
  - `FetchingStatus.tsx` + `StatusBadge.tsx`: fetch-progress pill (in-progress / completed / failed) on the `--severity-*` semantic tokens; status changes announced through the shared status live region.
  - `HolidayBadge.tsx`: next-public-holiday countdown chip (Nager.Date via `useNextHoliday`), timezone-aware; tapping opens the details dialog. Renders in the header on desktop and between pagination dots on mobile.
  - `HolidayConfetti.tsx`: celebratory confetti burst triggered on HK public holidays (once-per-day toast guarded by `weather-egg-holiday-toast`) or via the `c-c-f-f` key sequence (`useKeySequence`), respecting `prefers-reduced-motion`.
  - `LocalClock.tsx`: live `HH:MM` clock in the selected city's timezone; reads the shared `useMinuteTick` store, which ticks once per minute aligned to the minute boundary and re-syncs on `visibilitychange`.
  - `MobileSwiperDeck.tsx`: shared Swiper deck behind the mobile layout (forecast + nowcast panes, up to 4 slides); exposes an imperative `slideTo` for anchor-like jumps and `bulletGapAfterIndex` to seat `HolidayBadge` cleanly between dots, and `onSlideChangeStart(activeIndex)` (Swiper's `slideChangeTransitionStart`) so Index can mount the map slide's content as the deck approaches it.
  - `NowcastMapShared.tsx`: shared UI chrome (`NowcastTimelineBar`, `MapTopRightControls`, `SlowChip`, `MapErrorOverlay`, `StaleErrorPill`, `MapLegend`) reused by both `RainfallMapInner` and `MSCRainfallMapInner`.
  - `RainfallMap.tsx`: Chunk-split wrapper → `RainfallMapInner` (HKO gridded nowcast) via lazy loading. No "Load Map" prompt (user decision 2026-12-25): the inner auto-mounts behind `useMapMountGate` (the shell's `mount` prop; the card and header are never gated) and fetches immediately. The shell reads `weather-nowcast-cache-v2` synchronously at mount — fresh (≤ 15-min TTL) seeds instant paint, expired (≤ `NOWCAST_STALE_FALLBACK_MAX_MS`) still seeds real data — and hands it to the inner as React Query `initialData`. Error boundary catches lazy-chunk load failures.
  - `RainfallMapInner.tsx`: HKO gridded nowcast, one unified source (no crop-first scope toggle): it always fetches the sparse full domain via `/api/nowcast?mode=full` on web — native builds fetch HKO's file directly over the native HTTP stack (no CORS there) — gated by a `HEAD` `Last-Modified` freshness probe with cache-busting on decided downloads; `staleTime: NOWCAST_CACHE_TTL_MS`, `refetchInterval` = time left on the cache TTL (anchored on `dataUpdatedAt`, so the refresh lines up with cache expiry) floored at `REFETCH_ON_FAILURE_MS`, `retry: 1`. Cached rows are stamped with their cache write time, not the mount time, so a map first mounted long after the cache was read probes on mount instead of serving the start-up snapshot as fresh. A payload with zero rain cells is a valid dry result (grid `null`) and renders the basemap with a no-rain chip, not an error overlay; a wet → dry refresh removes the overlay. The `NowcastTimelineBar` floats at the map's bottom-left corner, and the camera never auto-fits — only a changed user location pans to the user at zoom 12.
  - `MSCRainfallMap.tsx`: Chunk-split wrapper → `MSCRainfallMapInner` (MSC GeoMet (Meteorological Service of Canada) rainfall WMS tile layer for Vancouver). Error boundary catches lazy-chunk load failures. Auto-loads without a prompt once its card is approached (same `useMapMountGate` as `RainfallMap`).
  - `MSCRainfallMapInner.tsx`: MSC WMS tile rendering with batch error tracking, tile load hang guard (20s), and retry nonce. Shows stale-data indicator when tiles fail to load.
  - `MapLibreMap.tsx`: MapLibre basemap wrapper (CARTO vector/raster tiles). Handles user location marker.
  - `SettingsMenu.tsx`: Global settings controls (Theme, Units, Language, Text size, City search / recent / geolocation, manual refresh, Feedback)
  - `OfflineIndicator.tsx`: Top-bar connectivity chip driven by `useOnlineStatus` — renders nothing while online; on `navigator.onLine` → offline shows an amber badge (`role="status"`, reuses the `data.offline` string) so users learn data may be stale before a fetch fails. On reconnect React Query's default `refetchOnReconnect` refreshes in the background. Direct (non-lazy) import: must be visible on a cold start that begins offline.
  - `WeatherAlerts.tsx`: HKO warning icons in the top bar; tapping opens a modal with the full safety text. Tap targets are **44×44 CSS px on mobile (WCAG 2.5.5 AAA)** with 28px icons, and 48×48 with 32px icons on `sm+`. Cancellation filter is case-insensitive on `actionCode` against `"CANCEL"`. HKO returns uppercase; a previous mixed-case compare silently let a cancelled amber rainstorm stay visible until 2026-07-31.
- `src/contexts/`: Global application state (split into `*Context.tsx` + `*Provider.tsx`)
  - `LanguageContext.tsx` / `LanguageProvider.tsx` / `translations.ts`: Manages i18n between English and Traditional Chinese (HK)
  - `ThemeContext.tsx` / `ThemeProvider.tsx`: Manages active theme (Light, Dark, and Sun-synced Auto via local `solar-times.ts`). The resolved theme is derived in render and persisted under `theme-resolved`; an inline script in `index.html` applies that value before first paint (mirrors the provider's fallback — keep both in step)
  - `UnitsContext.tsx` / `UnitsProvider.tsx`: Manages unit preference (metric/US), persisted to localStorage
  - `FontSizeContext.tsx` / `FontSizeProvider.tsx`: Manages UI text scale (Small 80% / Medium 100% / Large 125% root font-size), persisted to localStorage. Applied to `document.documentElement` so all rem-based Tailwind spacing/typography — the entire layout — rescales with it; `medium` removes the inline override.
- `src/hooks/`: React hooks
  - `useCitySearch.ts`: Open-Meteo Geocoding API autocomplete
  - `useIsMobile.ts`: single refcounted `matchMedia` (max-width: 1080px) listener shared by Index and both map components — replaces three duplicate MediaQueryList listeners
  - `useKeySequence.ts`: key-sequence detector (powers the `c-c-f-f` holiday confetti trigger)
  - `useLocateCity.ts`: shared "use my location" flow — browser/Capacitor geolocation → reverse geocode → city swap, with toast/error states
  - `useMapMountGate.ts`: mount gate for both nowcast map shells. ANDs the shell's `mount` prop (default true; Index flips it from the deck's slide-change event on mobile, where the deck clips off-screen slides, or from a keydown inside the deck for keyboard navigation) with a viewport gate on desktop — an `IntersectionObserver` on the map area with a 200px bottom margin that opens on first approach, or on the first Tab keydown (keyboard focus moves without scrolling, so a gated card with nothing focusable could never scroll into the margin), and opens at once when the observer is unavailable
  - `useMinuteTick.ts`: one shared minute-quantized clock store (`useSyncExternalStore`) for everything that reads wall-clock during render (theme day/night, sun-cycle strip, `LocalClock`, MSC analysis age) — ticks land on minute boundaries, a tab wake re-syncs and rebuilds the chain, one timer chain serves every consumer and runs only while subscribed
  - `useNextHoliday.ts`: React Query wrapper over the Nager.Date holiday fetch and next-holiday computation in the city's timezone
  - `useNowcastAutoLoad.ts`: idle-armed query fetching the KB-sized `/api/nowcast` crop for in-region cities (`15-min` TTL, floored at `REFETCH_ON_FAILURE_MS` after failures)
  - `useNowcastMap.ts`: shared map hooks (`useAutoplayStep`, `useSlowFlag`, `useBasemapDark`, `useMapLockRef`)
  - `useOnlineStatus.ts`: Returns `true` while the browser reports offline (consumed by `OfflineIndicator`)
  - `usePersistedEnum.ts`: localStorage-backed enum state hook shared by Theme, Units, and FontSize providers
  - `usePwaInstall.ts`: Tracks `beforeinstallprompt` and provides an `install()` helper
  - `useSelectedCity.ts`: City init (incl. deep-link query params), geo-swap, persistence wrapper
  - `useSunTimes.ts`: locally computed `todaySun` / `tomorrowSun` via `solar-times.ts`, keyed on a city-local day anchor so identities stay stable across minute ticks (rolls at the location's local midnight or on a city/timezone change)
  - `useWeatherWithProgress.ts`: `useQuery` wrapper with `loadProgress` per-source status, faster retry on failure
  - `useWarningChangeDetector.ts`: HKO warning set changes between polls (detects added/removed warnings)
- `src/lib/`: Core business logic and integrations
  - `weather.ts` (barrel): re-exports from sub-modules
  - `aria-utils.tsx`: Shared sr-only `aria-live` status region (`StatusRegionProvider` / `useStatusRegion`) for polite/assertive announcements
  - `StatusRegionProvider.tsx`: mounts the single sr-only `aria-live` region consumed via `aria-utils`
  - `weather/open-meteo.ts`: Open-Meteo API client + parameter assembly
  - `weather/geocoding.ts`: City search, reverse geocode, user location
  - `weather/storage.ts`: Default/recent city persistence helpers
  - `weather/codes.ts`: WMO weather-code to description/icon mapping
  - `weather/deep-link.ts`: shared-location query-param parser (`?lat=&lon=&name=`) and spectator-session guard
  - `weather/types.ts`: `GeoLocation`, `WeatherData`, `CurrentWeather`, `HourlyForecast`, `DailyForecast`, `MinutelyPrecipitation` interfaces
  - `hko-weather.ts` (barrel): re-exports from sub-modules
  - `hko-aqhi.ts`: AQHI (air-quality health index) from the EPD RSS feed via the same-origin `/aqhi-rss` proxy (dev Vite proxy / prod Vercel rewrite — the feed blocks cross-origin reads). Powers the quiet-shelf chips.
  - `hko-types.ts`: HKO API response interfaces (`HKOCurrentWeatherResponse`, `HKOForecastResponse`, `HKOWarning`, `HKOWarningSummaryResponse`)
  - `hko-bounds.ts`: `HK_BOUNDS`, `PRD_BOUNDS`, `isInHongKong`, `isInRainfallRegion`
  - `hko-stations.ts`: HKO stations + districts lookups (`findNearestStation`, `findNearestDistrict`, `get*Coordinates`)
  - `hko-translations.ts`: Station/district name translations (en ↔ tc)
  - `hko-psr.ts`: PSR ladder constant + `normalizePsr`, `psrToPercentage`, `psrNeedsUmbrella`
  - `hko-fetch.ts`: `hkoFetch<T>` base fetcher (8s timeout), plus data builders
  - `hko-icons.ts`: HKO icon → WMO code mapping, warning colors/icons
  - `weather-manager.ts`: Unified orchestrator and the single entry point; merges Open-Meteo + HKO with parallel fetching, fault tolerance, and progress callbacks
  - `constants.ts`: `STORAGE_KEYS` and `TIMING` maps (centralized), `QUIET` thresholds for quiet-shelf chips
  - `feedback.ts`: feedback intake — POSTs submissions to `/api/feedback` (Vercel function → Linear SUPPORT team)
  - `feedback-diagnostics.ts`: renders device context (build, display mode, viewport, platform) into the diagnostics block attached to feedback
  - `holidays/`: `nager.ts` (Nager.Date public-holidays client) + `nextHoliday.ts` (next-holiday lookup in a target timezone)
  - `fetch-utils.ts`: Shared `fetchWithTimeout`
  - `utils.ts`: Generic `cn()` and formatting helpers
  - `log.ts`: Conditional `console.*` logger (strips in production)
  - `devWarningSimulator.ts`: Dev-only simulated warnings store on `useSyncExternalStore` (`devAddWarning`, `devRemoveWarning`, `devClearWarnings`, `devResetBaseline`). Production returns empty arrays and zero nonce.
  - `carto.ts`: Carto basemap URL helpers (`cartoStyleUrl`, `cartoMapLibreRasterUrl`), validates `VITE_CARTO_API_KEY`
  - `nowcastCache.ts`: Rainfall nowcast localStorage cache (15-min TTL, LZ-string compressed)
  - `parsers.ts`: Generic data parsing utilities
  - `msc-wms.ts`: MSC GeoMet WMS tile fetching (geo.weather.gc.ca)
  - `msc-prefetch.ts`: MSC data prefetching strategy (tiered by connection type)
  - `native-http.ts`: `CapacitorHttp` text getter for proxy-dependent endpoints (`/hko-data`, `/aqhi-rss`) on native iOS/Android shells
  - `nowcastLocal.ts`: client fetcher for the KB-sized `/api/nowcast` crop (`localNowcastQueryKey`)
  - `parsers.ts`: Generic data parsing utilities
  - `rainfallBands.ts`: Rainfall color band definitions (`MIN_OVERLAY_MM = 0.2`, shared `RAINFALL_COLORS`)
  - `rainfallGrid.ts`: rectangular grid model for the HKO nowcast (real cell lat/lons; replaced the per-band GeoJSON + `turf.union` pipeline)
  - `rainfallGeoJson.ts`: converts grid cells to GeoJSON polygons for the map layer
  - `rain-start.ts`: "When will it rain?" merge (see Key logic concepts). Normalizes HKO grid windows + Open-Meteo `minutely_15`/hourly into one verdict (`RainStartForecast`); pure and unit-tested.
  - `weatherBands.ts`: display band tables for the hero's UV + AQHI stat chips (`UV_BANDS`, `AQHI_BANDS`, `uvBandFor`, `aqhiBandFor`), shared by the quiet shelf and the chips
  - `units.ts`: Unit conversion (`°C→°F`, `km/h→mph`, `mm→in`)
  - `share-forecast.ts`: Pure share-message builder for daily and hourly forecasts (see `ShareForecastButton`) + deep-link URL builder. Emojis come from `getWeatherIcon`, rain chance from `precipitationProbabilityMax` or the HKO PSR level via `psrToPercentage`, and dates render in the city's timezone per app language. Takes a `translate` callback so it stays framework-free.
  - `solar-times.ts`: Offline NOAA solar equations (`getSunTimes`, `getZoneOffsetMinutes`) computing sunrise/sunset locally from city coordinates and timezone
  - `queryPersistence.ts`: React Query localStorage persistence via `@tanstack/query-persist-client-core` (512 KB cap, schema-versioned)
  - `sw-observability.ts`: Service worker metrics
  - `widget-bridge.ts`: Android home-screen widget payload builder (`WIDGET_SCHEMA = 4`) + Capacitor `WeatherWidget` bridge
- `src/pages/`: Application routing layers
  - `Index.tsx`: Main dashboard layout with grid/flex responsiveness, and the owner of the deferred-mount gates. Mobile deck: the hourly and 7-day slides hold their Suspense skeletons until the deck is touched, a glance-strip chip jumps it, or the main thread goes idle once weather data is in (`TIMING.DECK_ARM_IDLE_TIMEOUT_MS` cap; a flat `TIMING.DECK_ARM_FALLBACK_MS` timer on Safari, which ships no `requestIdleCallback`). The map slide's `mount` opens on the deck's slide-change start or on any key inside the deck. The settings menu's Suspense fallback is sized like its trigger so the header does not shift while the chunk loads
  - `NotFound.tsx`: 404 handler
- `src/test/`: Vitest setup
  - `setup.ts`: Global test setup (jest-dom matchers, mocks, `vi.stubGlobal` for matchMedia)
  - `Integration.test.tsx`: Cross-component integration coverage for `CurrentWeather` + `HourlyForecast`
- Entry points: `src/main.tsx` (root render) and `src/App.tsx` (providers, router, error boundary). Serverless: `api/feedback.ts` (files feedback as Linear issues; needs `LINEAR_API_KEY`, responds `not_configured` without it) and `api/nowcast.ts` (cropped district nowcast for `RainStartBanner` + sparse `mode=full` stream for `RainfallMapInner`: rain rows plus the source's first row as a stamp, so a fully-dry file still carries its update time and the map reads "no rain" rather than a failed fetch). Native shells: `android/` and `ios/` (Capacitor builds, tracked on `mobile`).

## Key logic concepts

### Unified weather gateway
The orchestrator at `src/lib/weather-manager.ts` is the single point of entry for all weather data. It manages:
- **Location routing.** `isInHongKong(lat, lon)` toggles HKO enhancements. The rainfall map uses a broader `isInRainfallRegion(lat, lon)` check (Pearl River Delta) so Shenzhen and Guangzhou users also see nowcast data.
- **Hybrid fetching.** Open-Meteo (primary, global) and HKO (secondary, HK-only) run in parallel via `Promise.all`.
- **Merging.** HKO daily entries merge onto Open-Meteo's frame (backfilling wind, wind gusts, and daily max UV from Open-Meteo); current temperature, exact-station wind, exact-district observed rainfall, and EPD AQHI come from HKO when available. Sunrise/sunset are computed locally via `solar-times.ts` rather than read from either weather API.
- **Fault tolerance.** If HKO fails, Open-Meteo is returned with `hkoFailed: true` (banner shown in UI). If Open-Meteo fails and HKO succeeds, the gateway falls back to HKO-only data. If both fail, the error propagates to React Query.

### Rain-start verdict (`src/lib/rain-start.ts`)
The banner answers "when will it rain?" by merging three series into one timeline. All series are normalized to explicit rain windows `{ startMs, endMs, mm }` because their native semantics differ:
- **HKO gridded nowcast** (0–2 h, ~1 km cells): step ending at `T` covers `(T−30 min, T]`. Sampled at the selected location via `sampleRainGridAt` (nearest cell). Fed automatically for in-region sessions by `useNowcastAutoLoad` (a KB-sized crop from `/api/nowcast?lat=&lon=`), with the full-domain rain map cache (`['hkoGriddedRainfallNowcast']`) as fallback. Inside the grid's covered span, `dropOmInsideGridSpan` drops Open-Meteo windows so ~8 km model cells cannot contradict district observations (including dry crops).
- **Open-Meteo `minutely_15`** (`WeatherData.minutely`, fetched in the unified call): value at `T` is the preceding-15-minute sum → `(T−15 min, T]`.
- **Open-Meteo hourly** (fallback when minutely is missing): value at `T` is the preceding-hour sum → covers `(T−60 min, T]` (Open-Meteo aggregates precipitation backwards for both hourly and `minutely_15`).

Merge rules: dedupe by window start with the nowcast winning shared slots (both grids sit on whole-minute UTC boundaries since HKT is a whole-hour offset), drop closed windows, verdict from the first window ≥ `RAIN_THRESHOLD_MM` (0.2 mm — matches the rain map's `MIN_OVERLAY_MM` trace floor; sub-0.2 mm amounts are radar/model noise). Status is `raining-now` (window straddling now is wet, `endsAt` when a dry window follows), `rain-expected` (startsAt/startsInMinutes), or `no-rain` (within `horizonMinutes`).

**Text/strip alignment.** `RainStartBanner` passes `horizonMinutes: 96 × 15 min` (the sparkline's 24-bar span) so the verdict scans exactly the window the bars can show — a wet window 23 h out no longer announces "rain expected" over an all-dry strip. The strip carries a "next 6 h" label (`rainstart.horizon`) and the strip renders only for `rain-expected` / `raining-now` — a `no-rain` verdict hides it entirely.

**Precision tiering.** `source: 'hko-grid'` segments are district-accurate; Open-Meteo snaps requests to ~7–8 km model grid cells (verified 2026-09-17: Kwun Tong and Central return the identical cell), so Open-Meteo-backed copy carries a location-neutral "city-scale" qualifier (`城市尺度預報`) instead of implying district precision — the banner renders for every city, so the wording must not name Hong Kong.

### Caching and retry strategy

#### Multi-tier cache (read top-down on cold load)

1. **localStorage last-known snapshot** (`weather-last-known-v2`).
   Schema-versioned envelope: `{ v, cityId, lang, fetchedAt, data }`. Read
   synchronously at mount; used as React Query `initialData` with
   `initialDataUpdatedAt: 0` so the background fetch fires immediately.
   Cleared on city switch; overwritten on every successful fetch.

2. **React Query persister** (`weather-rq-cache-v1`). Serializes the full
   QueryClient to localStorage via `@tanstack/query-persist-client-core`.
   Guarded by `MAX_BYTES` (512 KB) to avoid quota overflows. Schema version
   (`PERSIST_SCHEMA_VERSION = 'v1'`) is compared against a `buster` field on
   restore; mismatch drops the cache. App.tsx passes the persister to
   `QueryClientProvider`'s `defaultOptions.queries.persist`.

3. **React Query** (in-memory, per-tab). Single source of truth at runtime.
   Per-source `sources: { om, hko }` field on every return drives the UI's
   banner tone (none / amber / red).

4. **Service worker** (Workbox Cache Storage API, cross-session). Five buckets,
   per-rule strategy and TTL — see the Service worker section below.

The hook augments cached-but-failed data with `fallbackSource: 'cache'`
when `query.error && query.data`, so the red offline banner can render
without the orchestrator having to handle that path itself.

#### React Query (in-memory, per-tab)
`useQuery` consumers live in `src/hooks/useWeatherWithProgress.ts`, `src/hooks/useNowcastAutoLoad.ts`, `src/hooks/useNextHoliday.ts`, `src/hooks/useCitySearch.ts`, and `src/components/RainfallMapInner.tsx`. Global `QueryClient` default `retry: 1` set in `src/App.tsx`.

**Query 1: `weather-unified`**
```ts
useQuery({
  queryKey: ['weather-unified', language, latitude, longitude],
  queryFn: () => fetchWeather(lat, lon, lang, onProgress),
  enabled: latitude !== undefined && longitude !== undefined,
  refetchInterval: hasFailure ? TIMING.REFETCH_ON_FAILURE_MS : TIMING.REFETCH_INTERVAL_MS,
  staleTime: hasFailure ? TIMING.REFETCH_ON_FAILURE_MS : TIMING.STALE_TIME_MS,
  placeholderData: 'keepPreviousData',
  initialData: readLastKnownWeather(cityId)?.data,
  initialDataUpdatedAt: 0,
});
```

**Query key shape.** `[language, lat, lon]` (language plus WGS-84 coordinates). Geolocation jitter is filtered upstream; `selectedCity` only swaps if `|Δlat| > 0.01 || |Δlon| > 0.01` (~1.1 km).

**Per-source TTL matrix.** Only the most-volatile slice for each source is enforced today, because `fetchWeather` returns a unified `WeatherData` blob per source. Per-field TTLs would require splitting the orchestrator into per-source-call paths, which is out of scope. The constants are on `TIMING` in `src/lib/constants.ts`:

| Source | Effective TTL | Rationale |
|---|---|---|
| OM | `STALE_TIME_MS` (5 min) | OM current/hourly is the volatile slice (OM updates ~hourly) |
| HKO | `HKO_WARNINGS_TTL_MS` (1 min) | Warnings are the volatile slice (push-driven, sub-minute expectation) |
| Local nowcast crop | `NOWCAST_CACHE_TTL_MS` (15 min) | `useNowcastAutoLoad` KB crop; floored at `REFETCH_ON_FAILURE_MS` on error |
| Nowcast map (RainfallMap) | `NOWCAST_CACHE_TTL_MS` (15 min) | Same TTL as the `weather-nowcast-cache-v2` cache it is seeded from; a `HEAD` `Last-Modified` probe skips the download while HKO's file is unchanged |

Geocoding and Nominatim reverse geocoding are direct fetches today (not React Query queries), so they have no app-level TTL. The Workbox `api-cache` bucket covers offline replay.

`hasFailure` is derived from `weather.sources` (`om.ok && hko.ok`) and
relaxes back to healthy cadence on next success.

**Query 2: `hkoGriddedRainfallNowcast`** (in `RainfallMapInner.tsx`)
```ts
useQuery({
  queryKey: ['hkoGriddedRainfallNowcast'],
  queryFn: /* HEAD-probe HKO's Last-Modified: unchanged → return the previous
              result; changed or unknown → GET with a one-off cache-busting param */,
  staleTime: TIMING.NOWCAST_CACHE_TTL_MS,
  refetchInterval: (query) => {
    // Next refetch when the cache TTL expires, anchored on dataUpdatedAt
    const cachedAt = query.state.dataUpdatedAt;
    if (!cachedAt) return TIMING.NOWCAST_CACHE_TTL_MS;
    // Floored: a negative interval reads as "no timer" and would stop the
    // auto-refresh for the rest of the session after one failed fetch
    return Math.max(cachedAt + TIMING.NOWCAST_CACHE_TTL_MS - Date.now(), TIMING.REFETCH_ON_FAILURE_MS);
  },
  initialData: cachedResult ?? undefined,                 // rows read from weather-nowcast-cache-v2 at mount
  initialDataUpdatedAt: cachedResult ? rowsWrittenAt : 0, // the cache's write time, not the mount time
  retry: 1,
  retryDelay: 1000,
});
```
Single global key. `queryFn` `HEAD`-probes HKO's `Last-Modified` when it already holds data and skips the download while the file is unchanged (`touchNowcastCache` restarts the localStorage TTL on that hit). `refetchInterval` is anchored on `dataUpdatedAt` so stale time and refresh cadence stay in sync. `initialDataUpdatedAt` carries the cache's own write time: the inner can mount long after the shell read the cache (mount gate), and stamping the rows with the mount time served a start-up snapshot as fresh for a whole TTL.

**Query 3: city search** (in `useCitySearch.ts`)
```ts
useQuery({
  queryKey: ['citySearch', input],
  queryFn: () => openMeteoGeocoding(input),
  enabled: input.length >= 2,
  staleTime: 5 * 60_000,
  retry: 0,
});
```
Directly wraps the Open-Meteo Geocoding API. Debounced by the component at 300ms to limit requests.

#### Per-source state

`WeatherData.sources` carries per-source freshness:

```ts
export type SourceState = {
  ok: boolean;          // did the most recent fetch attempt for this source succeed?
  cachedAt: number;     // epoch ms of last successful fetch for this source
  ttlMs: number;        // source-specific TTL
  isExpired: boolean;   // Date.now() - cachedAt > ttlMs
};
```

`ok: true` always implies `isExpired: false` (the orchestrator overwrites on success). On failure, `cachedAt` is 0 unless the hook backfills from the localStorage snapshot. That backfill is intentionally left out of the orchestrator to keep it small.

**Known corner case (accepted).** The red offline banner in `WeatherBanners.tsx` shows a timestamp via `mostRecentCachedAt(weather)`, which returns the max of `om.cachedAt` and `hko.cachedAt` (filtering 0s). When the rendered payload comes from a `localStorage` snapshot whose previous fetch was itself a partial (e.g. OM ok, HKO failed at snapshot time), `snapshot.sources.hko.cachedAt = 0` and the banner falls back to OM's timestamp. That is the time of the last successful OM fetch, not the time the partial payload was assembled. This reads as "cached from <OM fetch time>" when only OM was ever cached, which is mildly misleading but harmless. The red banner only renders when both APIs are down, and the working-source timestamp is still an honest upper bound on staleness. Fixing it would require either the orchestrator backfilling from the snapshot (a 5-line change in `weather-manager.ts`) or a separate `snapshotAssembledAt` timestamp on the envelope.

`fallbackSource` values:
- `undefined`: both sources live
- `'HKO'`: OM unavailable; the HKO-only fallback path produced the data (legacy banner)
- `'partial'`: one source live, the other failed (amber banner names the working one)
- `'cache'`: set by the hook, not the orchestrator, when `query.error && query.data`

#### Retry mechanism
- Global default `retry: 1` in `src/App.tsx` → **2 total attempts** (1 initial + 1 retry) per error
- `retryDelay`: React Query v5 default `(attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 30000)` → exponential backoff: 1s → 2s → 4s, capped at 30s
- RainfallMapInner sets `retry: 1` (one automatic retry on transient failure). After retry failure the query settles into error state and the UI shows the stale-data indicator or a full-screen error overlay with manual refetch button.

Retries are **coarse-grained**: each one re-runs the entire `queryFn`, including all parallel fetches and fallback logic. No per-leg retry, no circuit breaker, no `retryOnError` predicate.

All non-2xx responses throw and are retried equally. Manual `refetch()` does not reset `failureCount` or `retryDelay`. On full failure the React Query retry kicks in; the localStorage snapshot keeps the UI populated so the user sees the red offline banner instead of an error message.

#### Service worker (persistent, cross-session)
Configured in `vite.config.ts` via `vite-plugin-pwa` (Workbox). Precache covers every emitted JS/CSS file except the MapLibre chunks (runtime, worker, CSS — `workbox.globIgnores`): their first-visit burst competed with the app's own downloads, and the map's nowcast data is never cached, so an offline map has nothing to show. Five cache buckets, each rule `purgeOnQuotaError: true` and `cacheableResponse: statuses [0, 200]`:

| Bucket | Pattern | Strategy | Entries / TTL | Rationale |
|---|---|---|---|---|
| `api-cache` | api.open-meteo.com, geocoding-api.open-meteo.com, data.weather.gov.hk, nominatim.openstreetmap.org | NetworkFirst | 50 / 24h | Offline replay of API + geocoding responses (bounds the ~2.7 MB nowcast CSV) |
| `msc-tile-cache` | geo.weather.gc.ca (MSC nowcast tiles) | StaleWhileRevalidate | 200 / 1h | Cached tiles paint instantly while revalidating; 1h matches GeoMet freshness |
| `carto-basemap-cache` | basemaps.cartocdn.com | CacheFirst | 300 / 7d | Versioned/immutable tiles — the largest repeat-visit cost |
| `hko-proxy-cache` | `/hko-data/*` (local-origin proxy) | StaleWhileRevalidate | 50 / 30min | Instant map paint; TTL pinned to `NOWCAST_REFETCH_INTERVAL_MS` so stale nowcast is evicted |
| `aqhi-proxy-cache` | `/aqhi-rss/*` (local-origin proxy) | NetworkFirst | 10 / 1h | EPD publishes hourly; fresh when online, last-known reading offline |

The two proxy buckets exist for dev/prod parity: in dev the Vite proxy rewrites `/hko-data/*` and `/aqhi-rss/*`; in prod Vercel rewrites do (`vercel.json`). Either way the browser-visible URL is the local origin, so the SW can cache the response. `/api/nowcast?mode=full` is deliberately excluded from service-worker caching (locked by `src/lib/nowcastSwRoute.test.ts`) so nowcast refreshes never serve one cycle behind.

NetworkFirst rules replay the last successful response offline; StaleWhileRevalidate serves cached immediately and revalidates in the background. The cache does not survive a service worker update; the user must reopen the tab.

#### Fallback chain (per `fetchWeather` call)
| Outcome | Result | `fallbackSource` |
|---|---|---|
| Non-HK + OM ok | return OM (with `sources.om`) | — |
| Non-HK + OM fail | throw | — |
| HK + both ok | merged: `{...om, daily: merged, warnings, nearestStation, nearestDistrict}` (with `sources: { om, hko }`) | — |
| HK + OM ok, HKO error | `{...om, sources, hkoFailed: true}`; amber banner, faster TTL | `'partial'` |
| HK + OM fail, HKO ok (daily + current) | merged via `buildHKOWeatherData`; legacy HKO banner | `'HKO'` |
| HK + both fail → HKO-only fallback via `fetchHKOWeatherData` succeeds | HKO-only result with `sources.om.ok: false`, `sources.hko.ok: true` | `'HKO'` |
| HK + both fail → fallback also fails | error propagates to React Query (which uses the localStorage snapshot if available) | — |

#### Network timeouts
All timeouts defined in `src/lib/constants.ts` (`TIMING` object):
- Open-Meteo: **6s**
- HKO: **8s**
- EPD AQHI RSS: **3s** (`AQHI_TIMEOUT_MS`, 15-min parsed cache TTL)
- Nominatim reverse geocode: **4s**
- Nowcast full stream stall timeout: **10s** (`NOWCAST_STALL_TIMEOUT_MS`, resets on every streamed chunk)
- Local nowcast crop (`/api/nowcast`): **10s** (`LOCAL_NOWCAST_TIMEOUT_MS`)
- MSC GeoMet tiles: **30s** (`MSC_TIMEOUT_MS`)
- Default: **8s**

Timeouts throw → trigger React Query retry. No `Cache-Control` headers set or honored.

#### `localStorage` persistence
| Key | Purpose |
|---|---|
| `weather-default-city` | Last-selected city for cold-start seed |
| `weather-recent-cities` | Recent cities (max 3, MRU) for settings menu |
| `weather-language` | User language preference (`'en' \| 'tc'`) |
| `theme-mode` | User theme preference (`'light' \| 'dark' \| 'auto'`) |
| `theme-resolved` | Last theme `ThemeProvider` resolved (`'dark' \| 'light'`). Read by the pre-paint script in `index.html` so a dark session paints dark before React runs |
| `weather-units` | Preferred unit system (`'metric' \| 'us'`) |
| `weather-font-size` | UI text scale (`'small' \| 'medium' \| 'large'`) |
| `weather-last-known-v2` | Schema-versioned plain JSON envelope of the last successful weather fetch. Cold-start seed for instant first paint |
| `weather-rq-cache-v1` | Serialized React Query cache (`MAX_BYTES = 512 KB`, 30-min `maxAge`, `buster: 'v1'`) |
| `weather-nowcast-cache-v2` | Schema-versioned (`v3`) LZString-compressed sparse rain-only `CellRow[]` nowcast snapshot (15-min TTL) |
| `weather-egg-holiday-toast` | `yyyy-MM-dd` date of last HK holiday confetti toast (once-per-holiday guard) |

`weather-last-known-v2` is the new persistence layer. The app reads it synchronously on mount, clears it on city switch, and overwrites it on every successful `fetchWeather` call. The envelope's `cityId` (lat/lon rounded to 2 decimal places) prevents cross-city paint. A schema version mismatch or parse error causes a silent drop rather than a crash.

## Testing strategy
The project uses **Vitest** with jsdom (`pool: 'vmThreads'`, `unstubGlobals: true`). Coverage is split across layers (**767 tests**, 64 files on `mobile`):
- **Unit tests** (lib/):
  - `src/lib/weather.test.ts` (2), `src/lib/weather/hko-codes.test.ts` (15), `src/lib/weather/storage.test.ts` (13), `src/lib/weather/deep-link.test.ts` (12): Open-Meteo client/WMO codes, recent-cities/last-known storage, shared-location deep links.
  - `src/lib/hko-weather.test.ts` (47), `src/lib/hko-aqhi.test.ts` (19): PSR helpers, station/district lookup, bounds, HKO icons, warning helpers, EPD AQHI RSS parsing.
  - `src/lib/weather-manager.test.ts` (30): all `fetchWeather` orchestration branches: HK/non-HK routing, parallel fetch + merge (incl. observed rainfall, station wind, gust/UV backfill), HKO fallback, both-fail, progress callbacks, `lang` propagation.
  - `src/lib/solar-times.test.ts` (13): NOAA sunrise/sunset math, DST-aware `getZoneOffsetMinutes`, polar day/night handling.
  - `src/lib/devWarningSimulator.test.ts` (14): simulated warnings CRUD, baseline nonce bumping, dev-only isolation.
  - `src/lib/units.test.ts` (29), `src/lib/parsers.test.ts` (25), `src/lib/share-forecast.test.ts` (26), `src/lib/rain-start.test.ts` (22), `src/lib/nowcastLocal.test.ts` (7): unit conversions, tolerant API parsers, daily & hourly share messages + deep links, rain-start merge/verdict (`0.2 mm` floor), cropped local nowcast fetch.
  - `src/lib/rainfallGrid.test.ts` (17), `src/lib/rainfallGeoJson.test.ts` (3), `src/lib/nowcastCache.test.ts` (17), `src/lib/nowcastSwRoute.test.ts` (4), `src/lib/msc-wms.test.ts` (21), `src/lib/msc-prefetch.test.ts` (16), `src/lib/sw-observability.test.ts` (13), `src/lib/carto.test.ts` (1), `src/lib/holidays/nextHoliday.test.ts` (13).
  - `src/lib/native-http.test.ts` (7), `src/lib/widget-bridge.test.ts` (33): Capacitor native HTTP helper and Android widget payload builder/fixture schema validation.
  - `src/lib/__fixtures__/`: live HKO `warnsum` response snapshots (EN + TC, captured 2026-07-31). Used by `WeatherAlerts.test.tsx` to lock the uppercase `CANCEL` regression against the real API shape.
- **Hook tests** (hooks/):
  - `src/hooks/useWarningChangeDetector.test.ts` (18), `src/hooks/useNextHoliday.test.tsx` (4), `src/hooks/useKeySequence.test.tsx` (10), `src/hooks/useSelectedCity.test.ts` (7), `src/hooks/usePersistedEnum.test.ts` (4).
  - `src/hooks/useMinuteTick.test.ts` (5): minute-quantized read, flips exactly on the minute boundary, tab-wake re-sync + chain re-align, ignores `visibilitychange` while hidden, one timer chain for every consumer that stops on the last unsubscribe.
  - `src/hooks/useSunTimes.test.tsx` (6): identity stable across minute ticks, rolls at the city-local midnight, rolls on city change, null without a city, device-offset fallback.
- **Context tests** (contexts/):
  - `src/contexts/LanguageContext.test.tsx` (12), `src/contexts/ThemeContext.test.tsx` (11), `src/contexts/UnitsContext.test.tsx` (6), `src/contexts/FontSizeContext.test.tsx` (7).
- **Component & page tests** (components/, pages/):
  - `src/components/CurrentWeather.test.tsx` (46), `src/components/HourlyForecast.test.tsx` (13), `src/components/DailyForecast.test.tsx` (5), `src/components/ShareForecastButton.test.tsx` (3), `src/components/LocalClock.test.tsx` (4), `src/components/AtAGlance.test.tsx` (13), `src/components/RainStartBanner.test.tsx` (15), `src/components/OfflineIndicator.test.tsx` (5), `src/components/WeatherAlerts.test.tsx` (12), `src/components/WeatherBanners.test.tsx` (10), `src/components/SettingsMenu.test.tsx` (24), `src/components/CitySearch.test.tsx` (7), `src/components/FeedbackDialog.test.tsx` (10), `src/components/HolidayBadge.test.tsx` (6), `src/components/HolidayConfetti.test.tsx` (7), `src/pages/NotFound.test.tsx` (6).
  - `src/pages/Index.test.tsx` (3): page wiring — the hourly payload reaches the chart and the hero by identity on desktop, on the mobile deck once armed (held at its skeleton before), and a missing payload degrades to one shared empty list. Every data hook and child is mocked; no other test renders the page.
  - `src/components/RainfallMap.test.tsx` (9): mount-gate shell — inner held back while `mount` is false and mounted when true, desktop observer opens once on approach then stops observing, a Tab key opens the gate, mobile deck gate opens on `mount` alone; auto-load — the inner mounts with or without a cache and no "Load Map" prompt exists, and the shell never applies `no-swipe` (the live inner owns it).
  - `src/components/RainfallMapInner.test.tsx` (23): cached rows written inside the TTL read as fresh (no fetch on mount) while older rows refetch on mount; the freshness gate (HEAD probe changed/unchanged/failed, cold start); wet / dry / trace-only payloads resolve as data with the right chip, a malformed payload as an error overlay; the unified full-domain source (no crop-endpoint traffic, deck-swipe window around the blocking load, play bar ↔ no-rain-chip pairing); tap-to-inspect (auto-inspect, re-anchor, coverage-box honesty, scrub vs verdict anchoring, dismissal memory).
  - `src/components/MSCRainfallMap.test.tsx` (1): inner map waits for mount before rendering.
  - `src/components/SunCycleProgress.test.tsx` (2): countdown re-renders at the wall-clock minute boundary and re-syncs when the tab becomes visible again.
  - `src/components/MapLibreMap.test.tsx` (5), `src/components/MobileSwiperDeck.test.tsx` (4).
- **Integration tests**:
  - `src/test/Integration.test.tsx` (1): composes `CurrentWeather` + `HourlyForecast` with providers and fake timers.
  - `src/test/RechartsRender.test.tsx` (2): no-mock Recharts smoke — the real hourly `ComposedChart` renders in jsdom.
- **Serverless & release-tooling tests**:
  - `api/feedback.test.ts` (8), `api/nowcast.test.ts` (24): crop and full modes, incl. the full stream's output for a fully-dry source run through the real client parser. `scripts/commit-notes.test.mjs` (5).

Test infra: `matchMedia` stubbed globally in `src/test/setup.ts` via `vi.stubGlobal`; `unstubGlobals: true` in `vite.config.ts` auto-restores globals between tests.

## Observability

Client-side static SPA plus two serverless functions (`api/feedback.ts`, `api/nowcast.ts`). No third-party APM.

- **Vercel Analytics + Speed Insights.** `@vercel/analytics` (`<Analytics/>` in
  `main.tsx`) and `@vercel/speed-insights` (`<SpeedInsights/>` inside the router
  in `App.tsx`, fed the current route so per-route vitals are attributed
  correctly). First-party visitor counts + LCP/INP/CLS/TTFB in the Vercel
  dashboard, correlated with deploys.
- **SW lifecycle events.** `src/lib/sw-observability.ts` (`initSwObservability()`
  in `main.tsx`, before render) reports: `sw.unsupported`, `sw.registered`
  (sw.ready settled), `sw.register-error` (sw.ready rejected, or not settled
  within 30 s), `sw.update-available` (registration `updatefound`),
  `sw.controller-changed` (`controllerchange`; fires on first visit and on
  autoUpdate cutover). Dev → console via `logEvent`; prod → Vercel Analytics
  custom events via `track` (v2 API; v1 was `trackEvent`). The ready-watch is
  prod-only (no SW is registered in dev) and armed on `window.load`, when the
  injected `registerSW.js` calls `register()`. The injected script is
  fire-and-forget, so the 30 s timer is the only registration-failure signal.
- **Stuck-update detection.** High `sw.update-available` with low
  `sw.controller-changed` means autoUpdate is not applying to users.

## State management and styling
- **React Context API** handles user preferences with localStorage persistence (theme, language, units).
- **Tailwind CSS** drives the responsive layout: multi-column grids on desktop, vertical stacks on mobile, with a glass-morphism look. Staggered fade-ins and hover elevations keep the UI from feeling static.
