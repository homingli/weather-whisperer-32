# Performance

- Automatic data refetch every 5 minutes (falls back to 1 minute when any source has failed)
- Three-tier cache: `localStorage` last-known snapshot for cold-start paint, React Query for in-memory freshness with per-source TTLs, Workbox for cross-session offline replay (see [local-storage.md](./local-storage.md))
- Custom CSS animations in `index.css`, layered on Tailwind utilities
- Lazy-loaded heavy/conditional modules via `React.lazy` + `Suspense` (`HourlyForecast`, `DailyForecast`, `RainfallMap`, `MSCRainfallMap`, `MobileSwiperDeck`, `SettingsMenu`, `WeatherBanners`, `WeatherAlerts`, `HolidayBadge`, `HolidayConfetti`, `CitySearch`); the nowcast map section renders only for cities inside the PRD or Vancouver coverage box — the HKO map skips its "Load Map" prompt when `weather-nowcast-cache-v2` is fresh (15-min TTL) and otherwise waits for a tap before fetching `/api/nowcast?mode=full` (sparse rain-only rows on web), while the MSC Vancouver tile map auto-loads without a prompt
- Off-screen heavy content mounts late instead of inside the start-up task. Mobile deck: the hourly and 7-day slides hold their Suspense skeletons until the deck is touched, a glance-strip chip jumps it, or the main thread goes idle after weather data arrives (`TIMING.DECK_ARM_IDLE_TIMEOUT_MS` cap). Both nowcast maps: only the inner MapLibre map is gated (`mount` prop, `useMapMountGate`) — on desktop by an `IntersectionObserver` on the map card with a 200px bottom margin, on mobile by the deck's slide-change event, since the deck clips off-screen slides
- Minified production build via Vite
- Preconnect/dns-prefetch hints for external APIs and basemap tiles
- Shared `Intl.DateTimeFormat` cache (`src/lib/utils.ts`) avoids per-render formatter construction
- `LocalClock` isolates the per-tick re-render so the rest of the current-weather card stays referentially stable. The tick interval adapts to the displayed precision: 1s while seconds are visible on `sm+`, 60s when dropped below `sm`; it re-binds on viewport changes via `matchMedia`
- The `useSunTimes` minute tick keeps cheap identities stable: it keys its pair on a city-local day anchor (rolls at the location's local midnight, not each minute) and `HourlyForecast` memoizes its chart data, so the tick re-renders only the Index shell while the memo'd hero card and Recharts chart bail out instead of reconciling identical output every minute
- All diagnostic logging no-ops in production builds (gated on `import.meta.env.PROD`)
