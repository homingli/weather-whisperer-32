# Performance

- Automatic data refetch every 5 minutes (falls back to 1 minute when any source has failed); HKO district nowcast crop refreshes every 15 minutes (`useNowcastAutoLoad`, idle-armed after first paint) and the full nowcast map refreshes every 30 minutes (gated by a `HEAD` `Last-Modified` probe)
- Multi-tier cache: `localStorage` last-known snapshot (`weather-last-known-v2`) + React Query persister (`weather-rq-cache-v1`) for cold-start/reload paint, React Query in-memory freshness with per-source TTLs, and Workbox on web for cross-session offline replay (see [local-storage.md](./local-storage.md))
- Custom CSS animations in `index.css`, layered on Tailwind utilities
- Lazy-loaded heavy/conditional modules via `React.lazy` + `Suspense` (`HourlyForecast`, `DailyForecast`, `RainfallMap`, `MSCRainfallMap`, `MobileSwiperDeck`, `SettingsMenu`, `WeatherBanners`, `WeatherAlerts`, `HolidayBadge`, `HolidayConfetti`, `CitySearch`); the nowcast map section renders only for cities inside the PRD or Vancouver coverage box — the HKO map skips its "Load Map" prompt when `weather-nowcast-cache-v2` is fresh (15-min TTL) and otherwise waits for a tap before fetching `/api/nowcast?mode=full` (sparse rain-only rows on web), while the MSC Vancouver tile map auto-loads without a prompt
- Off-screen heavy content mounts late instead of inside the start-up task. Mobile deck: the hourly and 7-day slides hold their Suspense skeletons until the deck is touched, a glance-strip chip jumps it, or the main thread goes idle after weather data arrives (`TIMING.DECK_ARM_IDLE_TIMEOUT_MS` cap). Both nowcast maps: only the inner MapLibre map is gated (`mount` prop, `useMapMountGate`) — on desktop by an `IntersectionObserver` on the map card with a 200px bottom margin, on mobile by the deck's slide-change event, since the deck clips off-screen slides
- Minified production build via Vite
- Preconnect/dns-prefetch hints for external APIs and basemap tiles
- Shared `Intl.DateTimeFormat` cache (`src/lib/utils.ts`) avoids per-render formatter construction
- `LocalClock` isolates the per-minute re-render so the rest of the current-weather card stays referentially stable: displays `HH:MM` on all viewports, aligns its timer to the next minute boundary, and re-syncs immediately on `visibilitychange`
- All diagnostic logging no-ops in production builds (gated on `import.meta.env.PROD`)
