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
