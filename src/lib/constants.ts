/** Centralized constants: placeholder sentinels, storage keys, and timing values */

// ---------------------------------------------------------------------------
// Placeholder sentinels
// ---------------------------------------------------------------------------
// Used by PLACEHOLDER_CURRENT in Index.tsx and CurrentWeather.tsx.
// A value < SENTINEL_THRESHOLD means "no data yet — render - instead."
export const PLACEHOLDER_SENTINEL = -999;
export const SENTINEL_THRESHOLD = -100;

// ---------------------------------------------------------------------------
// Quiet-metric thresholds (CurrentWeather "quiet shelf")
// ---------------------------------------------------------------------------
// A metric at or below its threshold is "nothing to act on" and collapses
// to an icon-only chip in the quiet shelf; the value is revealed on hover,
// tap, or keyboard focus. High values always render the full widget.
// Empty data (SENTINEL_THRESHOLD) is a separate state and never goes quiet.
export const QUIET = {
  /** Below the nowcast "trace" cutoff (0.5 mm) — no measurable rain. */
  PRECIP_MM: 0.5,
  /** UV below 3 is WHO "Low" (0–2): no sun protection needed. */
  UV_MAX: 3,
  /** Comfortable humidity band (inclusive) — below is dry, above is muggy. */
  HUMIDITY_MIN: 30,
  HUMIDITY_MAX: 60,
  /** Calm wind (raw value is always km/h) — below this, compass direction is noise. */
  WIND_KMH: 20,
  /** AQHI at or below this value rests in the quiet shelf; only 5+ earns
   *  the full color-coded chip (HML-9). EPD's "Low" band is 1–3, but the
   *  moderate floor (4) is still routine air — not worth an alarm. */
  AQHI_MAX: 4,
} as const;

// ---------------------------------------------------------------------------
// Strong-weather thresholds (forecast surfacing)
// ---------------------------------------------------------------------------
/** Hourly/daily wind gust at or above this (km/h, transport unit) earns a
 *  visible annotation: a shaded band over the strong-gust hours in the
 *  hourly chart and the "gusts" row in the daily tooltip. 50 km/h is
 *  Beaufort 7 territory — umbrellas become hard to hold and walking takes
 *  effort; below this the sustained wind number already tells the story.
 *  Sits under Signal No. 3's 41–62 km/h sustained band, whose gusts
 *  typically run ~1.4× the mean. */
export const STRONG_WIND_GUST_KMH = 50;

// ---------------------------------------------------------------------------
// localStorage keys
// ---------------------------------------------------------------------------
export const STORAGE_KEYS = {
  LANGUAGE: 'weather-language',
  THEME_MODE: 'theme-mode',
  /** Last theme ThemeProvider resolved (`'dark' | 'light'`, raw string).
   *  Read by the pre-paint script in index.html so a dark session never
   *  paints a light first frame — the provider only applies the class in a
   *  passive effect, after first paint. */
  THEME_RESOLVED: 'theme-resolved',
  /** User's preferred unit system: 'metric' (default) or 'us'. */
  UNITS: 'weather-units',
  /** User's preferred UI text scale: 'small' | 'medium' (default) | 'large'.
   *  Applied as a percentage root font-size so all rem-based Tailwind
   *  spacing/typography scale with it (see FontSizeContext). */
  FONT_SIZE: 'weather-font-size',
  DEFAULT_CITY: 'weather-default-city',
  RECENT_CITIES: 'weather-recent-cities',
  /** Last-known weather snapshot for cold-start first paint. Schema-versioned. */
  LAST_KNOWN: 'weather-last-known-v2',
  /** Gridded rainfall nowcast snapshot (sparse rain-only rows). Read at
   *  mount so a fresh snapshot (≤ NOWCAST_CACHE_TTL_MS) paints the map with
   *  no network round-trip; an expired one still seeds it (allowStale).
   *  Schema-versioned. */
  NOWCAST_CACHE: 'weather-nowcast-cache-v2',
  /** Easter egg: `yyyy-MM-dd` of the last HK holiday the confetti toast fired
   *  for (see Index's holiday effect). Keeps the celebration a once-per-day
   *  surprise rather than a once-per-reload nag. */
  EGG_HOLIDAY_TOAST: 'weather-egg-holiday-toast',
} as const;

/** Bump when the LastKnownEnvelope shape changes; readers drop on mismatch.
 *  v2 — added the required `WeatherData.headline` field (HKO headline icon
 *  plan). Old v1 snapshots are missing `headline`, which crashes the
 *  `CurrentWeather` render path that reads `headline.source`. Dropping on
 *  mismatch lets users see a brief loading state (FetchingStatus overlay)
 *  while the live fetch populates the new shape; the alternative is
 *  optional propagation in `CurrentWeather` (added in tandem as a defensive
 *  guard against future shape drift). */
export const LAST_KNOWN_SCHEMA_VERSION = 2 as const;

/** Bump when the NowcastCacheEnvelope shape changes; readers drop on mismatch.
 *  v2 = LZString-compressed csvText (was raw CSV in v1).
 *  v3 = sparse rain-only CellRow[] instead of raw CSV (HML-43): ~10× smaller
 *  on disk (98.8% of CSV rows are 0.00) and cache-hit mounts skip the 58k-line
 *  CSV re-parse. v2 entries drop on read and re-fetch from the network. */
export const NOWCAST_CACHE_SCHEMA_VERSION = 3 as const;

/** Half-width of the HKO nearby (crop) nowcast box, in degrees. HKO cell
 *  spacing is ~0.018° lat / ~0.0195° lon, so ±0.1° ≈ ±5 cells each way ≈ an
 *  11 km square centered on the requested point — "neighborhood" at HKO's
 *  nowcast resolution without sampling single-cell noise. Lives here (not in
 *  api/nowcast.ts) because both the serverless cropper AND the client-side
 *  tap-to-inspect coverage box derive from it: one definition, no drift. */
export const NOWCAST_CROP_SPAN_DEG = 0.1;

// ---------------------------------------------------------------------------
// MSC (Meteorological Service of Canada) nowcast — GeoMet WMS
// ---------------------------------------------------------------------------
// The Vancouver nowcast is rendered from pre-rendered per-step WMS tiles
// served by GeoMet (geo.weather.gc.ca). No GRIB2 files are fetched or parsed
// (verified 2026-08-07: HRDPS grid template 262 is unsupported by the only
// maintained browser GRIB2 lib, and the data is JPEG2000-packed). GeoMet sends
// Access-Control-Allow-Origin: * and Cache-Control: max-age=3600.
// MSC layer/style names as standalone consts so the WMS tile requests all
// reference the same strings — a rename here can't silently diverge the tile
// requests from each other (review issue 6).
const MSC_LAYER = 'HRDPS-WEonG_2.5km_TotalPrecipIntensityIndex';
const MSC_STYLE = 'TotalPrecipIntensityIndex_Dis';

export const MSC = {
  /** GeoMet WMS endpoint (CORS *, HTTP max-age=3600). */
  WMS_URL: 'https://geo.weather.gc.ca/geomet',
  /** HRDPS Weather-Elements-on-Grid total precipitation intensity index. */
  LAYER: MSC_LAYER,
  /** GeoMet's discrete intensity color style (yellow → green → orange). */
  STYLE: MSC_STYLE,

  /** Forecast steps relative to the latest published run (1h..6h). The MSC
   *  source publishes no 0h step (verified: GRIB2 PT000H absent; WMS TIME
   *  dimension starts at run+1h). */
  STEP_HOURS: [1, 2, 3, 4, 5, 6] as const,
  /** Publish-lag guard: a run is only treated as published once it has been
   *  running for this many hours (HRDPS files appear ~1-2h after run start).
   *  Verified 2026-08-07 at 00:54Z/01:23Z: 18Z still latest while 00Z had
   *  not yet published. */
  RUN_PUBLISH_LAG_HOURS: 2,
} as const;

/** Vancouver metro coverage box (48.9-49.5°N / 122.3-124.0°W). */
export const VANCOUVER_BBOX = {
  north: 49.5,
  south: 48.9,
  west: -124.0,
  east: -122.3,
} as const;

/** Initial map center for the MSC nowcast. */
export const VANCOUVER_CENTER: [number, number] = [49.28, -123.12];

/** Check if coordinates are within the Vancouver nowcast coverage area. */
export function isInVancouverBox(lat: number, lon: number): boolean {
  return (
    lat >= VANCOUVER_BBOX.south &&
    lat <= VANCOUVER_BBOX.north &&
    lon >= VANCOUVER_BBOX.west &&
    lon <= VANCOUVER_BBOX.east
  );
}

// ---------------------------------------------------------------------------
// Timing constants (milliseconds)
// ---------------------------------------------------------------------------
export const TIMING = {
  /** Open-Meteo forecast API timeout */
  OPEN_METEO_TIMEOUT_MS: 6000,
  /** HKO Open Data API timeout */
  HKO_TIMEOUT_MS: 8000,
  /** Default timeout for fetchWithTimeout when caller doesn't pass one */
  FETCH_DEFAULT_TIMEOUT_MS: 8000,
  /** Nominatim reverse-geocode timeout */
  REVERSE_GEOCODE_TIMEOUT_MS: 4000,
  /** Browser geolocation timeout */
  GEOLOCATION_TIMEOUT_MS: 5000,
  /** Geolocation high-accuracy attempt (GPS fix can take a while outdoors) */
  GEOLOCATION_HIGH_ACCURACY_TIMEOUT_MS: 10000,
  /** Max age of a fallback geolocation fix before it's considered stale */
  GEOLOCATION_FALLBACK_MAX_AGE_MS: 30000,
  /** React Query staleTime for weather data */
  STALE_TIME_MS: 5 * 60 * 1000,
  /** React Query refetchInterval for weather data */
  REFETCH_INTERVAL_MS: 5 * 60 * 1000,
  /** Faster retry when last fetch failed */
  REFETCH_ON_FAILURE_MS: 60 * 1000,
  /** Auto-mode theme tick to re-evaluate sunrise/sunset */
  THEME_AUTO_TICK_MS: 5 * 60 * 1000,
  /** Rainfall timeline autoplay step interval */
  RAINFALL_AUTOPLAY_MS: 1500,
  /** Mobile deck: cap on the idle wait before the two off-screen chart slides
   *  mount, once weather data is in. Bounds requestIdleCallback, which fires
   *  at the first idle moment — usually long before this. */
  DECK_ARM_IDLE_TIMEOUT_MS: 3000,
  /** The same wait on engines without requestIdleCallback. Safari and iOS
   *  ship it only behind a flag, so every iPhone session pays this in full as
   *  a flat timer; it is shorter than the idle cap because nothing is waiting
   *  for an idle moment that never comes. */
  DECK_ARM_FALLBACK_MS: 1500,
  /** How long a load must hold before the nowcast map surfaces the
   *  slow-connection chip (so the spinner doesn't read as stuck). */
  NOWCAST_SLOW_CHIP_MS: 10_000,
  /** Gridded rainfall nowcast stall timeout: abort when no bytes arrive for
   *  this long. The timer resets on every chunk, so a healthy-but-slow
   *  download runs to completion; only a genuinely dead connection trips it.
   *  Replaces the old 30 s total deadline, which killed in-progress streams
   *  (surfacing as NS_BINDING_ABORTED) and forced a full re-download on
   *  retry (HML-43). */
  NOWCAST_STALL_TIMEOUT_MS: 10_000,
  /** Gridded rainfall nowcast background refetch interval (matches HKO 30-min generation cadence) */
  NOWCAST_REFETCH_INTERVAL_MS: 30 * 60 * 1000,
  /** Gridded rainfall nowcast localStorage cache TTL. Within this window,
   *  the snapshot seeds the query as fresh initialData (no network on
   *  mount). Aligned with HKO's 30-min generation cadence so the next
   *  refetch always sees a fresh file (worst case: cache expires 5 min
   *  before next file). */
  NOWCAST_CACHE_TTL_MS: 15 * 60 * 1000,
  /** Upper age bound for the expired-cache fallback seed (readNowcastCache's
   *  allowStale option): an expired snapshot up to this old still seeds the
   *  map's initialData, so a failed refresh degrades to the stale pill over
   *  real (old) data instead of a blocking error overlay. Beyond this the
   *  grid's ~2 h step horizon is entirely in the past — painting it as
   *  current misleads, so the error overlay is the honest state. */
  NOWCAST_STALE_FALLBACK_MAX_MS: 2 * 60 * 60 * 1000,
  /** District-scale nowcast crop fetch timeout (api/nowcast). Must exceed
   *  the function's own 15 s upstream budget — a cold fetch where the
   *  function spends its full budget waiting on HKO must still complete
   *  client-side, or the first (cache-warming) hit always fails. Sized for
   *  the throttled ~250 KB/s HKO→Vercel pipe (2.7 MB ≈ 11 s), not the
   *  ~8 MB/s fast windows. */
  LOCAL_NOWCAST_TIMEOUT_MS: 16_000,
  /** MSC GeoMet tile fetch timeout (30s — matches the HKO nowcast fetch). */
  MSC_TIMEOUT_MS: 30000,
  /** HKO warnings / storm signal TTL — push-driven, sub-minute user expectation. Used as the SourceState.ttlMs for HKO since warnings are the most volatile HKO slice in a unified fetch. */
  HKO_WARNINGS_TTL_MS: 60 * 1000,
  /** EPD AQHI feed min refetch interval. AQHI piggybacks the 5-min weather
   *  refresh loop but the feed only updates hourly, so a 15-min TTL keeps
   *  the proxy hits polite without a dedicated timer. */
  AQHI_TTL_MS: 15 * 60 * 1000,
  /** EPD AQHI feed fetch timeout. Shorter than HKO's 8s on purpose: AQHI
   *  rides the same Promise.all as warnings/daily, and an enhancement
   *  must not stall the critical trio for its full timeout every 15 min. */
  AQHI_TIMEOUT_MS: 3000,
} as const;