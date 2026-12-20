import { createRoot } from "react-dom/client";
import { Analytics } from "@vercel/analytics/react";
// Fontsource must be imported from JS: CSS @import in index.css breaks under
// Tailwind v4 (dangling url(./files/*) refs, no emitted fonts — see index.css).
import "@fontsource/outfit/300.css";
import "@fontsource/outfit/400.css";
import "@fontsource/outfit/500.css";
import "@fontsource/outfit/700.css";
import "@fontsource/playfair-display/latin-400.css";
import "@fontsource/playfair-display/latin-500.css";
import "@fontsource/playfair-display/latin-600.css";
import "@fontsource/playfair-display/latin-700.css";
import "@fontsource/playfair-display/latin-400-italic.css";
import App from "./App.tsx";
import "./index.css";
import { initSwObservability } from "@/lib/sw-observability";

// The hero's web fonts are first used when weather data arrives, so by
// default they only start downloading then and swap in after the hero has
// painted in fallback type. Ask for them here instead: the request overlaps
// the weather API wait. Measured on a Slow 4G cold start, the hero used to
// sit in fallback type for 0.5-0.9 s after the weather arrived; now all
// three faces have landed 0.2-0.5 s before the hero renders. Keep the list
// in step with the faces the hero renders in (`font-light` resolves to 400
// — Playfair Display ships no 300).
const HERO_FONT_FACES = [
  '300 1em "Outfit"',
  '400 1em "Playfair Display"',
  'italic 400 1em "Playfair Display"',
];
if (document.fonts?.load) {
  for (const face of HERO_FONT_FACES) {
    void document.fonts.load(face).catch(() => {});
  }
}

// Observe SW lifecycle before render so registration failures (bad deploy,
// missing /sw.js) are reported even when the app itself renders fine.
initSwObservability();

// One-off cache cleanup: the SW route that wrote the 'nowcast-full-cache'
// bucket (StaleWhileRevalidate on the nowcast GET — it answered the refresh
// button with one-cycle-stale data) was removed from vite.config.ts.
// Workbox never deletes a removed route's bucket, so drop it once here;
// deleting a non-existent cache is a no-op. Remove this block after a few
// release cycles.
if (typeof caches !== 'undefined') void caches.delete('nowcast-full-cache');

createRoot(document.getElementById("root")!).render(
  <>
    <Analytics />
    <App />
  </>
);
