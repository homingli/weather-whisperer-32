# Mobile changelog

User-visible changes in the Android sideload builds (`apk-v*` prereleases from
the `mobile` branch). One section per release, newest first: `make bump`
scaffolds the next section as a draft built from commits since the previous
release (New/Fixed/Polish), you prune or polish it, and `make upload` turns
the section into the GitHub release description. This file is separate from the
web app's `CHANGELOG.md`, which lives on `main`; releases before v0.8.4 predate
this file.

## v0.8.9

### Fixed

- Security pass — audit 19 → 0 advisories

### Polish

- Start-up jank cut — off-screen slides no longer mount at launch: the hourly and 7-day charts load when you touch the deck or when the app goes idle, the rain map as you swipe toward it. Start-up blocking time falls about 4x with a cached rain map (880–920 → 200–220 ms at 4x CPU throttle)

## v0.8.8

### New

- Hero caption shows the actual temperature ("Now 28°") — the real reading was nowhere on the pane, only apparent temp
- Sunrise/sunset computed on-device (NOAA solar math) — sun strip, hourly markers and the widget sun cell no longer depend on Open-Meteo; matches published times within a couple of minutes

### Fixed

- Auto theme no longer flips dark during the day when Open-Meteo is down — sun-synced mode now uses on-device sunrise/sunset, system preference only as last resort

## v0.8.7

### New

- Mode=full on /api/nowcast — sparse streamed CSV + HEAD probe
- District-accurate nowcast auto-load + observed district rainfall

### Fixed

- OM-failure banner as thin strip with status link + hourly unavailable card
- Precip bar band-grid width, localized precip aria-labels
- 24px+ status-link target
- Preserve viewport when theme change rebuilds the map
- Security pass — audit 31 → 1 advisories

### Polish

- Dedupe nowcast-map chrome, chunk boundary, persisted prefs
- Single palette source — RAINFALL_COLORS drives map paint, legend and hero bar
- Raise nowcast map widest zoom two levels
- Remove night shading from chart


## v0.8.6

### New

- Show every active HKO warning in both widgets — payload v4 warnings array
- 2x1 alerts-only widget — umbrella verdict + HKO warning
- Feels-like temp, single day/night sun cell, umbrella verdict
- Official HKO alert icon instead of colored text label
- 4x2 home-screen widget — temp, rain, HKO badge, sun times

### Fixed

- Preserve viewport when theme change rebuilds the map
- Stop the service worker from serving the previous bundle after an APK upgrade
- Clear the glyph in the empty state — launchers reapply RemoteViews in place
- Version the payload schema so an upgraded APK never renders the previous build's payload
- Umbrella verdict shows the absolute rain-start clock, not a frozen countdown

### Polish

- Remove night shading from chart
- Render warning icon at 96px so the 30dp view is crisp on 3x screens

## v0.8.5

### New

- Deep-link shared forecasts to the sender's location
- Holiday confetti, vacation badge on the deck dots, c-c-f-f trigger
- Night shading anchored to real sunset/sunrise times
- Strong-wind hours in hourly chart, gusts + daily UV max, HKO station wind for HK

### Fixed

- Default zoom 12 on both nowcast maps
- Transparent deck badge, c-c-f-f works at mobile viewports
- Type swiper instance ref as Swiper so typecheck passes
- Bind ReferenceAreas to yAxisId — bands never rendered; blue-gray gust shading

### Polish

- Gray border for warning-icon chips
- 1px border + white chip behind warning icons
- Shorten the load-map prompt — single line at 320px
- Gust band to 15% blue-gray, drop the yellow day wash, night tint to 12%
- Strong-gust hours shade as chart bands instead of tick glyphs

## v0.8.4

- **Holiday countdown badge moved to the header.** The "days until the next HK
  public holiday" chip now sits next to the clock instead of in the glance
  strip.
- **Clock reads HH:MM everywhere and ticks once a minute** instead of showing
  seconds in some places.
- **Quieter header location row.**
- **Hourly and 7-day forecast split into full-height swiper panes**, fixing the
  overlapping/clipped deck on low-resolution phones (HML-61).
- **Accessibility:** screen-reader-only forecast table captions no longer
  overlap the kicker label on WebKit (HML-63).
