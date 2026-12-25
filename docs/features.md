# Feature details

## Current weather

The hero section displays:
- **Location and time.** City name and local time formatted for that timezone (`HH:MM` via `LocalClock`)
- **Icon.** Large weather icon for current conditions (HKO icon taxonomy in HK when both sources are live, else WMO)
- **Temperature.** Current apparent temperature with a "feels like" label
- **Temperature caption.** Actual temperature (`Now 28°`), today's low and high (low first, left to right), and a 3-hour trend indicator
- **Condition.** Current observed district rainfall (HKO in HK, else Open-Meteo), precipitation bar, and humidity data
- **Umbrella indicator.** Whether an umbrella is recommended, based on current rain or upcoming precipitation
- **Sun-cycle strip.** Day/night progress bar driven by locally computed NOAA solar times (`solar-times.ts`); next sunset during the day, next sunrise at night, with exact times
- **UV index & AQHI chips.** Color-banded UV chip with localized band labels (Low / Moderate / High / Very High / Extreme), plus HK-only EPD AQHI (rests in the quiet shelf at ≤ 4; renders the full color-coded chip at 5+)

## At a glance (today + tomorrow)

`AtAGlance` is a thin, low-weight strip between the hero and the hourly/daily split on desktop, and above the swipe deck on mobile. It summarises `daily[0]` and `daily[1]` in the same per-day format: temp range (low → high) and rain chance (only when ≥ 20 %); wind intentionally stays off the strip (it lives on the daily cards). Each day's temperature group (kicker, icon, range) is a button that reveals the full daily forecast (desktop scroll / mobile deck advance); the groups share a line when they fit and wrap to one line per day when they don't. Each rain chip is its own button that jumps to the nowcast pane (map slide on mobile, section scroll on desktop) — where the 2-hour radar-based forecast lives — and degrades to static text when the city is outside nowcast coverage. A missing or sentinel day is skipped; with none left the strip renders nothing.

## Hourly forecast

8-hour forecast with an interactive line chart (falls back to an unavailable notice when Open-Meteo is down):
- Temperature trend (left Y-axis)
- Precipitation probability as translucent bars behind the temperature line (right Y-axis); the tooltip shows the chance and the expected rainfall in mm (or in)
- Strong-gust shading bands when wind gusts reach ≥ 50 km/h (`STRONG_WIND_GUST_KMH`)
- Sunrise (`☀︎`) and sunset (`☾`) vertical markers from locally computed solar times
- Share button in the card header (see "Share the forecast" below)

## Daily forecast

7-day forecast (today and tomorrow are also summarised in the `AtAGlance` strip above the deck) with:
- Min/max temperatures
- Weather conditions
- Precipitation probability
- Weather icons
- Tooltip and screen-reader table details for wind, strong wind gusts (≥ 50 km/h), and daily max UV index
- Share button in the card header (see "Share the forecast" below)

## Share the forecast

A share icon in both the daily and hourly forecast card headers composes the upcoming weather into a short, chat-friendly message and opens the platform share sheet (`navigator.share`); where no share sheet exists (desktop) the message is copied with a confirmation toast instead.

- The message is built by `buildForecastShareText` / `buildHourlyForecastShareText` (`src/lib/share-forecast.ts`) from `weather.daily` / `weather.hourly`, units, language, the city's timezone, and a deep link (`?lat=&lon=&name=`) so recipients open directly on the sender's city (`src/lib/weather/deep-link.ts`). It renders in English or Traditional Chinese to match the app and respects the unit setting.
- Share-sheet dismissal (`AbortError`) is treated as "user cancelled", not an error; any other share failure falls through to the clipboard fallback.
- Deliberately rejected: sharing the nowcast map as an image (MapLibre WebGL canvas + cross-origin tiles → `toDataURL()` taint risk, and a 2-hour nowcast is stale within the hour). A v2 branded image card may follow if the text share proves useful (see `TODO.md`).

## Settings and navigation

The hamburger menu covers:
- **Theme toggle.** Light, dark, and auto (sun-synced via local solar math) modes. The theme is applied before first paint by an inline script in `index.html`, so a dark session never flashes light while the app loads
- **Units toggle.** Metric (°C / km/h / mm) and US (°F / mph / in)
- **Language toggle.** English and Traditional Chinese
- **Text size toggle.** Small (80%), Medium (100%), and Large (125%) root font scale
- **Global city search.** Autocomplete over the Open-Meteo Geocoding API
- **Recent locations.** The last 3 visited cities
- **Current location.** One-tap geolocation
- **Manual refresh.** Fetches fresh data on demand; falls back to the last cached snapshot if the source is unreachable
- **Feedback.** In-app feedback dialog (`FeedbackDialog` → `/api/feedback` → Linear) with automatic device diagnostics and a clipboard fallback
- **Data-source credit.** "Data from Open-Meteo & HK Observatory" (or Open-Meteo alone outside Hong Kong) at the bottom of the menu — the page footer was removed so the forecast deck can use the full viewport height

## Weather alerts & connectivity

HKO warnings render as compact icons in the top bar; clicking opens a modal with the full safety text, and live changes trigger toast notifications and icon pulses:
- Typhoon signals (TC1, TC3, TC8, TC8B-D, TC9, TC10)
- Rainstorm warnings (Red, Amber, Black)
- Special weather advisories (Hot Weather, Cold Weather, Frost, etc.)
- Tsunami and landslip warnings
- 21 locally-hosted animated warning GIFs (no CDN dependencies)
- Cancelled warnings are filtered with `actionCode.toUpperCase() !== 'CANCEL'` (case-insensitive; HKO returns uppercase `CANCEL`). The filter is locked against the live fixture in `src/lib/__fixtures__/`
- **Offline indicator.** `OfflineIndicator` shows an amber chip in the top bar whenever the browser goes offline, paired with `WeatherBanners` for partial-source or cached-fallback notices.

## Holiday countdown & easter egg

For Hong Kong locations, `HolidayBadge` (`useNextHoliday` + Nager.Date) displays the countdown to the next public holiday (in the header on desktop, and between deck dots on mobile) and opens a holiday details dialog on tap. On a public holiday itself (or via the `c-c-f-f` key sequence), `HolidayConfetti` plays a celebratory burst (respecting `prefers-reduced-motion`).

## Rain-start banner

A thin strip above the at-a-glance row (both mobile and desktop layouts) answering "when will it rain?":
- **Rain expected around HH:MM · in ~N min** / **Raining now · easing around HH:MM**, with a small upcoming-precipitation bar strip labelled "next 6 h" (hidden on a no-rain verdict)
- Merges two free sources with complementary strengths: the HKO gridded nowcast (0–2 h, ~1 km cells — district-accurate) and Open-Meteo 15-minute/hourly precipitation (up to 6 h scanned — city-scale, ~8 km model cells, so Open-Meteo-backed copy carries a "city-scale" qualifier)
- The Open-Meteo 15-minute series arrives inside the existing unified weather fetch (no extra request). For in-region cities, `useNowcastAutoLoad` silently fetches a KB-sized crop from `/api/nowcast?lat=&lon=` after first paint to upgrade 0–2 h to district accuracy (falling back to the full-domain map cache once the rain map has mounted — its mount gate defers that until the card is approached — or Open-Meteo in local dev without serverless functions)
- Renders nothing when neither source has usable data or no rain is expected; phrasing refreshes on a minute tick
- Follows the selected city (wording stays location-neutral, not geolocation-only); a step counts as wet at ≥ 0.2 mm (`RAIN_THRESHOLD_MM = MIN_OVERLAY_MM` in `src/lib/rain-start.ts`), with amounts shown as bar heights rather than mm text

## Gridded rainfall nowcast

- HKO gridded rainfall data visualized on an interactive MapLibre map
- Covers Hong Kong and the Pearl River Delta (Shenzhen, Guangzhou, Macau, Zhuhai; extends into Guangdong, China)
- One unified data source on desktop and the mobile deck slide: the sparse rain-only domain streams via `/api/nowcast?mode=full` as soon as the map mounts (user decision 2026-12-25 — no "Load Map" prompt, no nearby/whole-region scope toggle); native builds fetch HKO's file directly over the native HTTP stack. `weather-nowcast-cache-v2` (schema v3, 15-min TTL) seeds the query: a fresh snapshot paints instantly with no network round-trip, an expired snapshot within 2 h still seeds real data (and refreshes silently on a healthy network), so a failed refresh degrades to the stale pill over hours-old cells instead of a blocking error. The fetch carries a cache-busted `HEAD` `Last-Modified` freshness probe and cache-busted `GET` downloads so refreshes never serve stale edge/browser responses. (The KB-sized district crop endpoint remains in service for the rain-start banner only.)
- The card and header always render; only the map itself waits for its mount gate (`useMapMountGate`) — on desktop until the card is approached or the first Tab key, on mobile until the deck starts moving to its slide
- A forecast with no rain is a valid result: the map shows the basemap with a "No rain detected right now" chip rather than an error, and a refresh that turns dry clears the overlay
- The timeline is a floating glass panel anchored at the map's bottom-left corner: Play/Pause button, the active step time (HH:MM), the timeline slider, and — on sm+ — clickable per-step buttons inside the panel. On phones it compacts to play + time + slider (the label row is sm+ only — the slider is the step selector there), so the controls hand every reclaimed pixel to the map. The panel never moves the camera
- Camera policy: the map never auto-zooms. It opens at the HK working zoom; only a changed user location pans to the user (no fitBounds on load or data arrival)
- Map follows underneath with the active timestep's color-bucketed GeoJSON overlay
- MSC GeoMet (Meteorological Service of Canada, Vancouver) rainfall tile layer via WMS, rendered through `MSCRainfallMap` (auto-loads without a prompt once its card is approached; same floating bottom-left timeline panel)
- Carto vector/raster basemap support (`VITE_CARTO_API_KEY` required in production builds; keyless/raster fallback in dev)
- Precise ending timestamps are derived from raw CSV `endTime` values
- User location blue pin marker with automatic map zoom to data extent
- Scroll wheel zoom, double-click zoom, and zoom controls
- Legend overlay bottom-right with seven color buckets from `0.2 - 0.5 mm` to `> 30 mm`; cells under `0.2 mm` are not drawn (trace amounts read as noise)
