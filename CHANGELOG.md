# Changelog

User-visible changes shipped to the app. Internal refactors, test additions, and dev-only tooling are noted in git history.

The format loosely follows [Keep a Changelog](https://keepachangelog.com/): each entry is a date with grouped subsections (Added / Changed / Fixed / Notes). Versions are not formal; entries are ordered newest-first.

## Unreleased

### Added
- **Share the forecast with friends.** A new share icon in the 7-day
  forecast card composes the upcoming days into a short message —
  "Weather in Hong Kong for the coming days: ☀️ Sat, Sep 19 · Clear
  sky · 24–28°C 🌧️ Sun, Sep 20 · Light rain · 60% rain …" plus a link
  to the app — and opens the phone's share sheet so you can send it
  straight to the group chat before an outdoor event. On devices
  without a share sheet the message is copied with a confirmation
  toast, ready to paste. Temps follow your unit setting and the
  message renders in English or Traditional Chinese to match the app.
- **Rain-start banner ("when will it rain?").** A thin strip above the
  at-a-glance row reads "Rain expected around 15:30 · in ~45 min" or
  "Raining now · easing around 17:00", with a small
  upcoming-precipitation bar strip labelled "next 6 h" — and hides
  itself when no rain is expected within that span. Text and bars scan
  the same 6-hour span; bar height scales with the
  rain amount in each window and the bar where rain begins is
  highlighted. It merges two
  free sources with complementary strengths: the HKO gridded nowcast
  (0–2 h, ~1 km cells — district-accurate) and Open-Meteo's 15-minute
  precipitation series, which now arrives inside the existing weather
  fetch (no extra request). Open-Meteo's model grid
  is city-scale (~8 km cells — Kwun Tong and Central get the same
  forecast), so segments it backs carry a location-neutral "city-scale"
  qualifier (城市尺度預報) instead
  of implying district precision. The banner reads the rain map's cached
  data when available (upgrading the 0–2 h segment to district accuracy)
  and never triggers the 2.7 MB nowcast download itself. Both English
  and Traditional Chinese.
- **Offline indicator in the top bar.** A small amber "Currently offline"
  chip appears next to the clock the moment the browser reports it is
  offline, and disappears when connectivity returns — at which point the
  weather refetches automatically in the background. Previously the app
  only told you about connectivity after a refresh actually failed (the
  red cached-data banner); the chip is the proactive heads-up that pairs
  with it. Reuses the banner's wording in both languages.
- **Text size setting in the menu (Small / Medium / Large).** A new pill in
  the settings menu scales the whole UI by setting the root font-size
  (80% / 100% / 125% of the browser default), so every rem-based
  Tailwind size — text, spacing, icons, tap targets — rescales together:
  `Small` fits more on low-resolution phones, `Large` reads better. The
  choice persists in localStorage and is applied before first paint (no
  flash of the default scale). `Medium` is the previous look, unchanged.
  The few fixed-px text utilities (hero numerals, kicker labels, small
  captions) were converted to rem so they scale too; chart-internal SVG
  label sizes are intentionally left fixed to avoid label collisions in
  the fixed chart geometry.

### Changed
- **Faster first load on slow connections.** On a first visit the
  service worker downloaded the whole app for offline use right after
  the page loaded, including the map engine — about 430 kB compressed
  that competed with the weather data and fonts the first screen was
  waiting for, plus a second copy of the large app icon. That download
  is now half the size (1.25 MB → 620 kB compressed) and no longer
  holds them up. The hero's display fonts also start
  downloading at launch instead of after the weather arrives, so the
  temperature no longer appears in a fallback typeface and swaps half a
  second later on a slow connection. The favicon now comes from the app
  itself (a 4 kB local icon) instead of a 128 kB image on a third-party
  bucket.
- **Charts and maps load late, app paints first.** The hourly and 7-day
  charts and both nowcast maps used to mount inside the start-up task,
  competing with the hero card for the main thread. They first hold
  skeletons until the deck is touched, a glance chip jumps to them, or the
  main thread goes idle; both maps mount only as their card is approached
  (IntersectionObserver / deck slide / Tab key), and a fresh-cache start
  skips the "Load Map" prompt entirely. (Ported from the mobile line, v0.8.9.)
- **Smoother long sessions on mid-range phones.** The sun-time pair used
  to change identity every minute, forcing the hero card and the hourly
  chart through a full Recharts reconciliation each minute even though
  nothing on screen changed. Sun times are now anchored to the city-local
  day (rolling at local midnight, as before) and the chart data is
  memoized, so the minute tick re-renders only the layout shell —
  measured ~10 ms per tick saved on desktop, multiples of that on phones.
- **AQHI stays quiet until it hits 5.** The air-quality display used to
  switch to its prominent color-coded chip as soon as the index left the
  "Low" band — an AQHI of 4 (EPD's "Moderate" floor) was enough to grab
  the full widget. The bar is now one notch higher: only an AQHI of 5 or
  above earns the full chip, and 4 and below rest in the small muted
  quiet shelf alongside humidity, UV, and wind. Routine air should not
  look like an alarm.
- **Trace amounts (< 0.2 mm) no longer count as rain.** The rainfall
  nowcast map stops painting its lightest-blue cells for amounts under
  0.2 mm — the legend's first bucket now starts at 0.2–0.5 mm, and
  anything lighter is simply not drawn. The rain-start strip raises its
  bar to match: a 15-minute window must reach 0.2 mm (previously
  0.1 mm) before the banner announces "rain expected". Sub-0.2 mm
  readings are radar/model noise, and both surfaces used to flag them
  as rain that never materialized.
- **At-a-glance strip: rain jumps to the nowcast, arrow removed.** The
  rain-percentage chip (shown when the chance is ≥ 20 %) is now its own
  button that takes you straight to the rainfall nowcast pane — the map
  slide on mobile, the bottom map section on desktop — where the
  2-hour radar-based forecast lives. Outside nowcast coverage (no PRD or
  Vancouver pane) the chip stays plain text. Each day's temperature group
  keeps its old behavior (reveals the full daily forecast), and the
  down-arrow at the end of the strip is gone — the row now reads as two
  plain controls. Rain-chip labels are full sentences for screen readers
  in both languages ("Rain chance 80%. View the rainfall nowcast map.").
- **Hero temperature caption now reads low → high.** The muted line under
  the hero ("L 24°C · H 32°C · 3° warmer by 03:00 PM") previously led with
  the high; the low now comes first, left to right, in both the visible
  caption and its screen-reader label (en + tc).
- **At-a-glance strip now covers today, not just tomorrow.** `TomorrowGlance`
  is `AtAGlance`: the thin strip between the hero and the hourly/daily
  split (above the swipe deck on mobile) summarises `daily[0]` and
  `daily[1]` in the same per-day format (range, rain ≥ 20 %). Each
  day is one group — kicker, icon, low/high, rain — and the groups
  share a line when they fit and wrap to one line per day on narrow
  screens; the row stays a single button (full per-day sentence in the
  `aria-label`, joined by "; "). The range reads low → high, matching the
  hero caption. A missing or sentinel day is skipped, so partial
  forecasts degrade to a single-day strip.
- **Wind removed from the at-a-glance strip.** The strip now reads kicker,
  icon, low/high, rain ≥ 20 % per day — the wind clause crowded narrow
  screens (it already hid below 360 px). Wind is unchanged on the daily
  forecast cards and in the hourly chart, and the screen-reader sentence
  drops the wind clause to match what is shown.

### Fixed
- **Dark mode no longer starts on a light page.** The theme is applied
  before the first paint (a small inline script reads the saved theme)
  instead of after the app's JavaScript has loaded, which on a slow
  connection left a light page on screen for most of the load. `Auto`
  sessions start on the theme the app last resolved for them and
  correct it as soon as the selected city's sun times are known.
- **Header no longer jumps on wide screens while loading.** The
  placeholder shown while the settings menu's code loads now matches
  the menu button's size, so the header keeps its layout instead of
  shifting by 8 px — a shift browsers rated "poor" layout stability on
  about half of throttled desktop cold loads.
- **"Refresh gridded nowcast" now fetches live data.** The app's offline
  cache answered the rain map's refresh (and its 15-min background
  refresh) with the previous download before checking the network, so the
  displayed nowcast ran roughly one refresh cycle (~15 min) behind the
  observatory's latest file and a refresh click needed a second click to
  catch up. The rain map now downloads straight from the source whenever
  it decides to fetch (a refresh click, or a scheduled refresh where the
  observatory has published a newer file); offline it keeps the last grid
  with the existing "couldn't refresh" notice.
- **Rain map no longer reports a failed fetch on a rain-free day.** When
  no rain is forecast anywhere in the region, the rain map's data feed
  carried no rows at all, which the app read as a broken download. The
  feed now always carries one timestamped row, so the map shows "No rain
  detected right now".
- **HK daily wind no longer shows 0 km/h.** The HKO daily forecast does
  not publish wind, so the parser seeds `windSpeedMax: 0` placeholders;
  the Open-Meteo merge only backfilled sunrise/sunset, so the 0 leaked
  into the at-a-glance strip and the daily cards (today's day-max read 0
  while the live wind was, say, 13 km/h). The merge now backfills wind
  speed + direction from Open-Meteo for HKO daily rows, as the parser
  comment always intended. (The HKO-only fallback, used when Open-Meteo
  is fully down, still has no wind source and keeps 0.)
- **Narrow-phone overflow in the rainfall map timeline.** The nowcast step
  labels in both map cards (HKO + MSC) sat in a single `justify-between`
  flex row sized to its content, so the MSC map's many GeoMet steps pushed
  the row past the card edge on 375–402 px iPhones and clipped against the
  card's `overflow-x: hidden`. The step row now scrolls horizontally
  (hidden scrollbar) when it outgrows the card, and the flex column holding
  it got `min-w-0` so the scroll rail can actually constrain. Caught by the
  new viewport audit (below).
- **Full-bleed PWA no longer collides with the notch / home indicator.**
  The viewport meta now includes `viewport-fit=cover` (iOS Safari + the
  standalone PWA previously letterboxed the app instead of using the full
  display), and the app column pads with `env(safe-area-inset-*)` on all
  four edges, so header actions clear the status bar / Dynamic Island and
  the bottom pagination + footer clear the home indicator. On browsers
  without a device inset the padding is unchanged.
- **Intermittent blank map on mobile** when clicking "Load Map" for the nowcast rainfall card (resolved via `invalidateSize()`/`ResizeObserver` in the prior map layer before the MapLibre GL JS migration).
- **Cold-start snapshot crash on upgrade.** Snapshot schema bumped to v2 (drops legacy v1 envelopes missing `headline`); `CurrentWeatherProps.headline` made optional with an OM default as a defensive guard.

### Notes
- **Responsive viewport audit tooling.** `npm run audit:viewports` walks
  the app at every iPhone portrait logical width (375 → 440 CSS px,
  including 402×874 and 375×812) across the main route, forecast and
  rainfall-map slides, settings, alert badges/toasts and the offline banner,
  asserting no page-level horizontal overflow, no vertical page scroll,
  no clipped hero numerals and no overlapping interactive controls. Runs
  offline on recorded fixtures; screenshots land in `scripts/audit/shots/`.
  See `scripts/audit/README.md`.

## Earlier Unreleased (HKO headline icon)

### Added
- **HKO-native headline icon + label** for HK coordinates when both Open-Meteo and HKO are live. The hero now reads HKO's own icon taxonomy (50–93), which is more granular than WMO 4677 for current conditions: night variants (70–77), special atmospheric states (`Windy` 80, `Dry` 81, `Humid` 82, `Fog` 83, `Mist` 84, `Haze` 85), and temperature states (`Hot` 90, `Warm` 91, `Cool` 92, `Cold` 93). For example, on a humid HK day the headline now reads `Humid` instead of the lossy WMO-mapped `Moderate rain` that the previous path produced.
- **`HeadlineInfo` polymorphism** on `WeatherData`. `headline.source` is `'hko' | 'om'`; when `'hko'`, `headline.hkoIconCode` carries the source code. Always present; non-HK paths write `{ source: 'om' }`.

### Changed
- **Night headline labels renamed** from HKO's `Fine` to natural English (`Clear` / `Clear periods` / `Clear intervals` / `Clear periods with a few showers` / `Clear intervals with showers`). HK-English visitors and local users don't recognise `Fine` as the nighttime counterpart to `Sunny`; the new wording parallels the daytime labels and matches `Sunny ↔ Clear`. HK Traditional Chinese parallels: `天晴` ↔ `天晴` (same character for both; the day/night split is carried by the lucide `Sun`/`Moon` icon, as in HKO's reference wording).
- **HK Traditional Chinese HKO descriptions** reworked to follow HKO conventions. The biggest fix: `hko.desc.sunnyIntervals` (code 52) was previously set to `陽光驟雨` (HKO's wording for code 54, "Sunshine + showers"); now `部分時間有陽光` for 52, with 54 keeping `陽光驟雨`. Day/night parallels now share vocabulary (50/70 = `天晴`, 51/71 = `短暫天晴`, etc.).

### Notes
- **Headline only.** Daily forecast tiles still use lossy WMO labels. This plan improves the hero rendering because that's where users scan first; the daily strip continues to look up HKO daily icons through the legacy `hkoIconToWeatherCode()` translator (`src/lib/hko-fetch.ts`). The asymmetry is intentional and is the most likely surprise for HK users: daily-tile icons may show `Moderate rain` while the hero reads `Humid`.
- **HKO icon schema drift guard.** If HKO returns the sentinel `9999` (or `NaN`, or an empty array) on the `Icon` field, the headline falls through to the WMO path. Verified by `weather-manager.test.ts` "headline propagation" block.
- **TC review status.** Strings follow HKO conventions; confirm with a native HK Traditional Chinese speaker before user-facing announcements.
- **Scope is HK + both sources live only.** PRD region continues to use Open-Meteo (no PRD-data-layer change here). Non-HK coordinates use Open-Meteo. The HKO-only fallback path (`fallbackSource: 'HKO'`) picks up the headline swap mechanically.
- **No new dependency.** HKO icon mapping uses `Wind`, `Droplets`, `ThermometerSun`, `ThermometerSnowflake` from `lucide-react`. The defensive `?? Cloud` fallback in `getHKOIconNode` stays as cheap insurance against future lucide removals.

## Earlier history

Pre-2026-08-02 work is documented in `ARCHITECTURE.md` and git history. Notable prior milestones:
- `feat/us-metrics-support`: metric ↔ US unit toggle
- `feat/api-boundary-parsers`: tolerant API-boundary parsing with shape-drift logging
- `feat/a11y-low-hanging-fruit`: WCAG 2.1 AA fixes from the ada-compliance plan
- `feat/editorial-app`: paper-cream editorial redesign + mobile swiper deck
