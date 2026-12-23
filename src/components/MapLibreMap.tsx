import { useEffect, useRef } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { ErrorEvent as MapLibreErrorEvent, Map, MapMouseEvent } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';

// maplibre-gl v6 ships ESM-only and loads its worker from a real URL. A
// bundler's import.meta.url can't resolve to the worker file inside the
// module graph, so point it at the Vite-bundled worker chunk. `?worker&url`
// (not plain `?url`) routes the file through Vite's worker pipeline and emits
// a self-contained chunk — the dist worker imports its sibling shared chunk,
// which a verbatim `?url` copy would omit in production builds.
maplibregl.setWorkerUrl(workerUrl);
import type { RainfallFeatureCollection } from '@/lib/rainfallGeoJson';
import { RAINFALL_BANDS } from '@/lib/rainfallBands';
import { cartoApiKey, cartoMapLibreRasterUrl, cartoStyleUrl } from '@/lib/carto';

const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>';

// Fill-color expression for the rainfall layer, built from RAINFALL_BANDS so
// the canvas colors can't drift from the legend (both read the same table).
// The last band's max is Infinity — no ['<='] case can express it, so it
// becomes the expression's fallback color.
const RAINFALL_FILL_COLOR = [
  'case',
  ...RAINFALL_BANDS.slice(0, -1).flatMap(({ max, color }) => [['<=', ['get', 'value'], max], color]),
  RAINFALL_BANDS[RAINFALL_BANDS.length - 1].color,
];

/**
 * Run `install` once the map's style is safe to add sources/layers to.
 *
 * MapLibre's `style.load` fires as soon as the style JSON is applied, but
 * `isStyleLoaded()` only turns true once the style's sources/tiles settle.
 * An effect that runs in that gap — overlay data arrived after
 * `style.load` fired but before the map finished loading — and waits on
 * `once('style.load')` is listening for an event that already passed, so
 * the install never runs and the overlay stays blank even though the
 * basemap renders. The map-level `load` event fires exactly once when the
 * map is fully loaded (`map.loaded()` first true) and therefore cannot be
 * missed while the map is still coming up; `style.load` is kept armed too
 * so a style swap (e.g. the raster error fallback) that happens while
 * waiting still installs as soon as the replacement style is ready.
 *
 * Returns a cleanup that cancels the pending listeners.
 */
function installWhenStyleReady(map: Map, install: () => void): () => void {
  if (map.isStyleLoaded()) {
    install();
    return () => {};
  }
  let cancelled = false;
  const onMapLoad = () => {
    if (!cancelled) install();
  };
  const onStyleLoad = () => {
    // style.load fires when the JSON applies; tiles may still be loading,
    // so defer to the map-level 'load' unless the style is fully settled.
    if (!cancelled && map.isStyleLoaded()) install();
  };
  map.once('load', onMapLoad);
  map.once('style.load', onStyleLoad);
  return () => {
    cancelled = true;
    map.off('load', onMapLoad);
    map.off('style.load', onStyleLoad);
  };
}

export interface MapLibreMapProps {
  center: [number, number];
  zoom: number;
  minZoom: number;
  maxZoom: number;
  interactive?: boolean;
  dark: boolean;
  ariaLabel: string;
  marker?: [number, number];
  rainfall?: RainfallFeatureCollection;
  wms?: { url: string; layer: string; style: string; time: string; opacity: number; nonce: number };
  onMap?: (map: Map | null) => void;
  /** Map tap/click (no drag): delivers [lng, lat] of the tapped point.
   *  MapLibre's 'click' only fires when the pointer didn't move enough to
   *  count as a pan, so scrubbing the view never spams it. */
  onMapClick?: (lng: number, lat: number) => void;
  onOverlayLoading?: () => void;
  onOverlayLoaded?: () => void;
  onOverlayError?: () => void;
}

export function MapLibreMap({ center, zoom, minZoom, maxZoom, dark, ariaLabel, interactive = true, marker, rainfall, wms, onMap, onMapClick, onOverlayLoading, onOverlayLoaded, onOverlayError }: MapLibreMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<Map | null>(null);
  const markerRef = useRef<maplibregl.Marker | null>(null);
  const fallbackRef = useRef(false);
  const wmsErrorHandlerRef = useRef<((event: MapLibreErrorEvent) => void) | null>(null);
  // Viewport of the outgoing map, captured in the cleanup below and consumed
  // by the next construction. Theme changes rebuild the map here, and the
  // parents' one-shot viewport init (GPS centering) has already run on the
  // outgoing instance — without this carry-over the rebuilt map snaps back to
  // the constructor default, silently discarding the GPS center.
  const lastViewRef = useRef<{ center: [number, number]; zoom: number } | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    fallbackRef.current = false;
    const startView = lastViewRef.current ?? { center, zoom };
    lastViewRef.current = null;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: cartoStyleUrl(dark ? 'dark-matter' : 'positron'),
      center: startView.center,
      zoom: startView.zoom,
      minZoom,
      maxZoom,
      attributionControl: { compact: true },
      transformRequest: (url) => {
        if (!cartoApiKey || !url.includes('cartocdn.com') || url.includes('key=')) return { url };
        return { url: `${url}${url.includes('?') ? '&' : '?'}key=${encodeURIComponent(cartoApiKey)}` };
      },
    });
    mapRef.current = map;
    onMap?.(map);
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-left');
    const canvas = map.getCanvas();
    const handleContextLost = (event: Event) => event.preventDefault();
    canvas.addEventListener('webglcontextlost', handleContextLost, false);
    let styleLoaded = false;
    map.once('style.load', () => { styleLoaded = true; });
    map.on('error', () => {
      if (styleLoaded || fallbackRef.current) return;
      fallbackRef.current = true;
      map.setStyle({
        version: 8,
        sources: { carto: { type: 'raster', tiles: [cartoMapLibreRasterUrl(dark ? 'dark_all' : 'light_all')], tileSize: 256, attribution: ATTRIBUTION } },
        layers: [{ id: 'carto-raster', type: 'raster', source: 'carto' }],
      });
    });
    return () => {
      markerRef.current?.remove();
      markerRef.current = null;
      canvas.removeEventListener('webglcontextlost', handleContextLost);
      // Capture before remove() tears the transform down; getCenter().toArray()
      // is [lng, lat], matching the center prop's order.
      lastViewRef.current = { center: map.getCenter().toArray() as [number, number], zoom: map.getZoom() };
      map.remove();
      mapRef.current = null;
      onMap?.(null);
    };
    // Map recreated only when theme changes; dynamic layers are handled below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dark]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const handlers = [map.dragPan, map.scrollZoom, map.doubleClickZoom, map.boxZoom, map.keyboard];
    for (const handler of handlers) {
      if (interactive) handler.enable();
      else handler.disable();
    }
  }, [interactive]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !marker) return;
    markerRef.current?.remove();
    markerRef.current = new maplibregl.Marker({ color: '#2563eb' }).setLngLat(marker).addTo(map);
  }, [marker]);

  // Click handler lives in a ref so a changing callback identity doesn't
  // detach/reattach the listener on every parent render; the effect keyed
  // on `dark` re-attaches it to the map instance the theme rebuild made.
  const onMapClickRef = useRef(onMapClick);
  useEffect(() => {
    onMapClickRef.current = onMapClick;
  });
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !onMapClick) return;
    const handler = (event: MapMouseEvent) => onMapClickRef.current?.(event.lngLat.lng, event.lngLat.lat);
    map.on('click', handler);
    return () => {
      map.off('click', handler);
    };
  }, [onMapClick, dark]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    // Wet→dry transition: an absent rainfall must REMOVE the overlay, not
    // just skip the install — otherwise the last wet cells stay painted
    // under the no-rain chip when a refetch resolves a dry (grid-null)
    // payload. Remove-if-exists, mirroring the msc-wms install.
    if (!rainfall) {
      if (map.getLayer('hko-rainfall')) map.removeLayer('hko-rainfall');
      if (map.getSource('hko-rainfall')) map.removeSource('hko-rainfall');
      return;
    }
    const install = () => {
      if (map.getSource('hko-rainfall')) (map.getSource('hko-rainfall') as maplibregl.GeoJSONSource).setData(rainfall as never);
      else {
        map.addSource('hko-rainfall', { type: 'geojson', data: rainfall as never });
        // RainfallMapInner's GeoJSON omits cells under MIN_OVERLAY_MM, so every
        // feature here is visible rain — constant opacity, no value case needed.
        map.addLayer({ id: 'hko-rainfall', type: 'fill', source: 'hko-rainfall', paint: { 'fill-color': RAINFALL_FILL_COLOR as never, 'fill-opacity': 0.5 } });
      }
    };
    return installWhenStyleReady(map, install);
  }, [rainfall, dark]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !wms) return;
    if (wmsErrorHandlerRef.current) {
      map.off('error', wmsErrorHandlerRef.current);
      wmsErrorHandlerRef.current = null;
    }
    const install = () => {
      const url = `${wms.url}?service=WMS&request=GetMap&version=1.1.1&format=image/png&transparent=true&width=256&height=256&srs=EPSG:3857&layers=${encodeURIComponent(wms.layer)}&styles=${encodeURIComponent(wms.style)}&time=${encodeURIComponent(wms.time)}&bbox={bbox-epsg-3857}`;
      onOverlayLoading?.();
      if (map.getLayer('msc-wms')) map.removeLayer('msc-wms');
      if (map.getSource('msc-wms')) map.removeSource('msc-wms');
      map.addSource('msc-wms', { type: 'raster', tiles: [url], tileSize: 256 });
      map.addLayer({ id: 'msc-wms', type: 'raster', source: 'msc-wms', paint: { 'raster-opacity': wms.opacity } });
      // Source errors bubble to the map with `sourceId` merged onto the event
      // (Evented.fire extends the fired event with the source's parent data),
      // but the v6 ErrorEvent class type doesn't declare it — narrow locally.
      const sourceError = (event: MapLibreErrorEvent) => {
        if ((event as MapLibreErrorEvent & { sourceId?: string }).sourceId === 'msc-wms') onOverlayError?.();
      };
      wmsErrorHandlerRef.current = sourceError;
      map.on('error', sourceError);
      const done = () => { onOverlayLoaded?.(); map.off('idle', done); };
      map.once('idle', done);
    };
    const cancelWait = installWhenStyleReady(map, install);
    return () => {
      cancelWait();
      if (wmsErrorHandlerRef.current) {
        map.off('error', wmsErrorHandlerRef.current);
        wmsErrorHandlerRef.current = null;
      }
    };
  }, [wms, dark, onOverlayLoading, onOverlayLoaded, onOverlayError]);

  return <div ref={containerRef} role="application" aria-label={ariaLabel} className="w-full h-full" />;
}
