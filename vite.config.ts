/// <reference types="vitest" />
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";
import { readFileSync } from "node:fs";
import { VitePWA } from "vite-plugin-pwa";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  if (mode === 'production' && !env.VITE_CARTO_API_KEY?.trim()) {
    throw new Error('VITE_CARTO_API_KEY is required for production builds');
  }

  // Build identity for feedback diagnostics (see feedback-diagnostics.ts).
  // Read via node:fs (not a JSON import) to keep tsconfig.node.json as-is;
  // the build timestamp matters more than the version here — package.json
  // sits at 0.0.0 and stale-PWA reports are the bug class to pin down.
  const pkg = JSON.parse(
    readFileSync(new URL('./package.json', import.meta.url), 'utf8'),
  ) as { version: string };

  return ({
  server: {
    host: "::",
    port: 8080,
    allowedHosts: ['.lh'],
    proxy: {
      '/hko-data': {
        target: 'https://data.weather.gov.hk/weatherAPI/hko_data',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/hko-data/, '')
      },
      // EPD AQHI RSS (issue #99) — mirrors the Vercel rewrite in prod.
      // aqhi.gov.hk blocks cross-origin browser reads, same as HKO data.
      '/aqhi-rss': {
        target: 'https://www.aqhi.gov.hk/epd/ddata/html/out',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/aqhi-rss/, '')
      },
      // Rain map nowcast. Prod serves this from the /api/nowcast Vercel
      // function (mode=full: zero rows filtered out, Last-Modified
      // forwarded), but dev has no functions. HKO serves the raw file here,
      // tolerates the ?mode=full query the client appends, and honours HEAD
      // (with Last-Modified, verified 2026-11-09), so the map's freshness
      // probe behaves identically. Dev pays the full ~2.7 MB download; the
      // client parser drops zeros either way.
      '/api/nowcast': {
        target: 'https://data.weather.gov.hk',
        changeOrigin: true,
        rewrite: () => '/weatherAPI/hko_data/F3/Gridded_rainfall_nowcast.csv',
        // Only the rain map's mode=full streams here. The banner's crop
        // GETs keep #158's dev contract — fail fast into the fallback
        // chain — instead of silently downloading the full 2.7 MB file per
        // location and misreading domain-wide rows as a "crop".
        bypass: (req) => {
          const url = new URL(req.url ?? '/', 'http://localhost');
          return url.searchParams.get('mode') === 'full' ? undefined : false;
        }
      }
    }
  },
  plugins: [
    react({
      babel: {
        // React Compiler: automatic memoization for components and hooks
        // that pass its validation. The oxlint react rules (set-state-in-
        // effect, refs, purity, ...) are the same diagnostics, enforced at
        // lint time — keep that gate green or the compiler silently skips
        // the offending component (no memoization, no error, no warning).
        // Known skips, verified 2026-12-18: useSelectedCity + MapLibreMap
        // (intentional stale closures hidden behind exhaustive-deps
        // suppressions) and useLocateCity + FeedbackDialog (try/finally and
        // throw-in-try, unsupported constructs). They run unoptimized.
        plugins: [["babel-plugin-react-compiler", {}]],
      },
    }),
    // Progressive Web App support
    VitePWA({
      registerType: 'autoUpdate',
      // Native (Capacitor) builds ship the web assets inside the APK, so a
      // service worker buys no offline capability there — it only lets the
      // previous build's precache keep serving the OLD bundle after an APK
      // upgrade (measured on the API 36 emulator: still two launches behind).
      // selfDestroying emits a sw.js that unregisters itself and clears its
      // caches, which also repairs installs already carrying the old worker.
      // CAPACITOR_BUILD is set by the cap:sync script only.
      selfDestroying: !!process.env.CAPACITOR_BUILD,
      manifest: {
        name: 'Weather Whisperer',
        short_name: 'Weather',
        start_url: '/',
        display: 'standalone',
        background_color: '#ffffff',
        theme_color: '#4f46e5',
        icons: [
          {
            src: '/icons/icon-192x192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            // Same artwork as the plain 512 icon it replaced; one entry with
            // both purposes keeps the SW precache from downloading the file
            // twice.
            src: '/icons/icon-512x512-maskable.png',
            sizes: '512x512',
            purpose: 'any maskable',
          },
        ],
      },
      workbox: {
        // Precache the app shell for offline replay — except the MapLibre
        // chunks (runtime + worker + CSS, ~1.55 MB raw / ~400 kB compressed).
        // generateSW precaches every emitted JS/CSS file and Workbox fetches
        // the manifest right after `load`, so on a first visit that burst
        // shared the line with the app's own downloads: measured on a Slow
        // 4G cold start, the hero web font landed at 3.5 s instead of 2.2 s
        // and the charts chunk at 3.2 s instead of 2.1 s. The rain map does
        // not justify it — its nowcast data is deliberately never cached (see
        // the nowcast route note below), so an offline map is a stale shell
        // at best. The chunks stay in the HTTP cache once a session has
        // loaded them. Chunk names come from Vite: re-check them if the map
        // imports are reshuffled.
        globIgnores: [
          'assets/useNowcastMap-*.js', // maplibre-gl runtime
          'assets/useNowcastMap-*.css', // maplibre-gl.css
          'assets/maplibre-gl-worker-*.js',
        ],
        // Basic offline caching; no push notifications by default
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/(api\.open-meteo\.com|geocoding-api\.open-meteo\.com|data\.weather\.gov\.hk|nominatim\.openstreetmap\.org)\/.*/i,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'api-cache',
              expiration: {
                maxEntries: 50,
                maxAgeSeconds: 60 * 60 * 24, // 1 day
                // ~5 MB cap per bucket; nowcast CSV (~2.7 MB) is large so the
                // 50-entry × 2.7 MB worst-case (~135 MB) was unbounded before.
                purgeOnQuotaError: true,
              },
              cacheableResponse: {
                statuses: [0, 200]
              }
            },
          },
          // MSC nowcast tiles come from GeoMet (geo.weather.gc.ca). GeoMet
          // already sends Cache-Control: max-age=3600, but the SW rule keeps
          // tiles available offline / instantly on revisit and bounds the
          // cache (small PNGs; 200 entries ≈ ~1 MB worst case). Tiles are
          // time-stamped, so keep the cap at the 1h GeoMet freshness window
          // to avoid serving an outdated forecast.
          {
            urlPattern: /^https:\/\/geo\.weather\.gc\.ca\/.*/i,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'msc-tile-cache',
              expiration: {
                maxEntries: 200,
                maxAgeSeconds: 60 * 60, // 1h, matches GeoMet max-age
                purgeOnQuotaError: true,
              },
              cacheableResponse: {
                statuses: [0, 200]
              }
            },
          },
          // Carto basemap tiles (used by both nowcast maps, light + dark) are
          // effectively immutable per style — Carto versions them on the CDN
          // path, so there is no freshness need. CacheFirst + 7d so revisits
          // don't re-fetch the whole basemap (the largest repeat-visit cost),
          // while maxEntries + purgeOnQuotaError bound the quota on mobile.
          {
            urlPattern: /^https:\/\/(?:[a-d]\.)?basemaps\.cartocdn\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'carto-basemap-cache',
              expiration: {
                maxEntries: 300,
                maxAgeSeconds: 60 * 60 * 24 * 7, // 7d — versioned/immutable
                purgeOnQuotaError: true,
              },
              cacheableResponse: {
                statuses: [0, 200]
              }
            },
          },
          // Legacy HKO proxy path (/hko-data → data.weather.gov.hk): the
          // nowcast moved to the same-origin nowcast endpoint and no web
          // code fetches /hko-data any more — the route stays as bounded
          // offline cover for any stray proxied HKO GET. The rain map's
          // nowcast deliberately has NO route (see the anchor comment
          // below); SWR here must never be extended to time-sensitive
          // forecast data.
          {
            urlPattern: /\/hko-data\/.*/i,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'hko-proxy-cache',
              expiration: {
                maxEntries: 50,
                maxAgeSeconds: 30 * 60, // 30 min, matches NOWCAST_REFETCH_INTERVAL_MS
                purgeOnQuotaError: true,
              },
              cacheableResponse: {
                statuses: [0, 200]
              }
            },
          },
          // Deliberately NO service-worker route for the rain map's nowcast
          // GET (same-origin nowcast endpoint, mode=full). A
          // StaleWhileRevalidate route here answered the page from cache and
          // only revalidated for the NEXT request, so every app fetch — the
          // "Refresh gridded nowcast" button and the 15-min background
          // refetch alike — showed data one fetch cycle (~15 min) behind
          // HKO, and needed two refresh clicks to catch up. Freshness is
          // owned by the client instead: HEAD probe skips the download when
          // the file is unchanged (RainfallMapInner), localStorage
          // initialData (nowcastCache) paints the grid instantly on cold
          // mounts, and an offline GET fails into the map's stale-data pill
          // / error overlay. A nowcast is useless when stale — never cache
          // it. Locked by src/lib/nowcastSwRoute.test.ts. (The host-wide
          // api-cache route also lists HKO's origin domain — dormant: the
          // web app only fetches the same-origin endpoint, and native
          // builds run no SW. Cache-busting for the decided-download path
          // lives in RainfallMapInner's queryFn, which appends a one-off
          // query param to defeat the browser HTTP cache and the Vercel
          // edge SWR window.)
          // EPD AQHI RSS via the same-origin proxy (dev Vite proxy / prod
          // Vercel rewrite). The feed refreshes hourly, so NetworkFirst with
          // a 1h cap: fresh when online, last-known reading offline.
          {
            urlPattern: /\/aqhi-rss\/.*/i,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'aqhi-proxy-cache',
              expiration: {
                maxEntries: 10,
                maxAgeSeconds: 60 * 60, // 1h, matches EPD publish cadence
                purgeOnQuotaError: true,
              },
              cacheableResponse: {
                statuses: [0, 200]
              }
            },
          },
        ],
      },
    }),
  ],
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
    // One jsdom per worker instead of per test file — jsdom setup was 50% of
    // tracked suite time (51 environments created per run).
    pool: 'vmThreads',
    // Safety net for the shared-per-worker globals: auto-restore vi.stubGlobal
    // stubs after each test so a missed manual unstub cannot leak into sibling
    // files.
    unstubGlobals: true,
  },
  });
});
