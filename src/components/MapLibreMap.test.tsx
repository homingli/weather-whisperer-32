import { render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// The theme change destroys and rebuilds the Map instance (creation effect
// keyed on `dark`). Functional guard for the viewport carry-over: whatever
// the parent's viewport-init effect put on the outgoing map (the GPS center)
// must seed the replacement instead of the constructor default snapping back.

// vi.hoisted so the vi.mock factories below (evaluated during import
// hoisting) can reference the fakes, and the test body can assert on the
// constructed instances.
const { FakeMap, FakeMarker, FakePopup, instances, markers, popups } = vi.hoisted(() => {
  interface FakeMapOptions {
    center: [number, number];
    zoom: number;
  }

  class FakeMap {
    options: FakeMapOptions;
    center: [number, number];
    zoom: number;
    removed = false;
    // Named properties — MapLibreMap toggles map.dragPan.enable() etc.
    dragPan = { enable: () => {}, disable: () => {} };
    scrollZoom = { enable: () => {}, disable: () => {} };
    doubleClickZoom = { enable: () => {}, disable: () => {} };
    boxZoom = { enable: () => {}, disable: () => {} };
    keyboard = { enable: () => {}, disable: () => {} };
    // Source/layer registries — the rainfall + WMS overlay effects call
    // addSource/getSource/addLayer; the geojson fake records setData calls.
    sources = new Map<
      string,
      { type: string; data?: unknown; setDataCalls: unknown[]; setData?: (data: unknown) => void }
    >();
    layers: { id?: string; type?: string }[] = [];

    constructor(options: FakeMapOptions) {
      this.options = { ...options };
      this.center = options.center;
      this.zoom = options.zoom;
      registry.instances.push(this);
    }

    getCenter() {
      // Minimal stand-in for maplibre's LngLat.
      return { toArray: () => this.center };
    }

    getZoom() {
      return this.zoom;
    }

    setCenter(center: [number, number]) {
      this.center = center;
    }

    setZoom(zoom: number) {
      this.zoom = zoom;
    }

    isStyleLoaded() {
      return true;
    }

    addSource(id: string, spec: { type: string; data?: unknown }) {
      const source: {
        type: string;
        data?: unknown;
        setDataCalls: unknown[];
        setData?: (data: unknown) => void;
      } = { type: spec.type, data: spec.data, setDataCalls: [] };
      if (spec.type === 'geojson') {
        source.setData = (data: unknown) => {
          source.data = data;
          source.setDataCalls.push(data);
        };
      }
      this.sources.set(id, source);
    }

    getSource(id: string) {
      return this.sources.get(id) ?? null;
    }

    addLayer(spec: { id?: string; type?: string }) {
      this.layers.push(spec);
    }

    getLayer(id: string) {
      return this.layers.find((l) => l.id === id);
    }

    removeLayer(id: string) {
      this.layers = this.layers.filter((l) => l.id !== id);
    }

    removeSource(id: string) {
      this.sources.delete(id);
    }

    on() {}
    once() {}
    off() {}
    addControl() {}
    getCanvas() {
      return document.createElement('div');
    }
    getContainer() {
      return document.createElement('div');
    }
    setStyle() {}
    remove() {
      this.removed = true;
    }
  }

  class FakeMarker {
    options: { element?: HTMLElement } | undefined;
    lngLat: [number, number] | null = null;
    addedTo: unknown = null;
    removed = false;
    constructor(options?: { element?: HTMLElement }) {
      this.options = options;
      registry.markers.push(this);
    }
    setLngLat(lngLat: [number, number]) {
      this.lngLat = lngLat;
      return this;
    }
    addTo(map: unknown) {
      this.addedTo = map;
      return this;
    }
    remove() {
      this.removed = true;
    }
  }

  class FakePopup {
    options: Record<string, unknown>;
    lngLat: [number, number] | null = null;
    content: Node | null = null;
    addedTo: unknown = null;
    removed = false;
    constructor(options: Record<string, unknown>) {
      this.options = options;
      registry.popups.push(this);
    }
    setLngLat(lngLat: [number, number]) {
      this.lngLat = lngLat;
      return this;
    }
    setDOMContent(content: Node) {
      this.content = content;
      return this;
    }
    addTo(map: unknown) {
      this.addedTo = map;
      return this;
    }
    remove() {
      this.removed = true;
    }
  }

  const registry = {
    instances: [] as unknown[],
    markers: [] as unknown[],
    popups: [] as unknown[],
  };
  return {
    FakeMap,
    FakeMarker,
    FakePopup,
    instances: registry.instances,
    markers: registry.markers,
    popups: registry.popups,
  };
});

vi.mock('maplibre-gl', () => ({
  setWorkerUrl: () => {},
  Map: FakeMap,
  Marker: FakeMarker,
  Popup: FakePopup,
  NavigationControl: class {},
}));

vi.mock('maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url', () => ({
  default: 'map-worker-fake.js',
}));

import { MapLibreMap } from './MapLibreMap';

const baseProps = {
  center: [114.10, 22.40] as [number, number],
  zoom: 12,
  minZoom: 6,
  maxZoom: 17,
  dark: false,
  ariaLabel: 'rainfall map',
};

const asMap = (instance: unknown) => instance as InstanceType<typeof FakeMap>;

describe('MapLibreMap viewport carry-over across theme recreation', () => {
  beforeEach(() => {
    instances.length = 0;
  });

  it('seeds the first map from props', () => {
    render(<MapLibreMap {...baseProps} />);
    expect(instances).toHaveLength(1);
    const first = asMap(instances[0]);
    expect(first.options.center).toEqual([114.10, 22.40]);
    expect(first.options.zoom).toBe(12);
  });

  it("re-applies the outgoing map's viewport when the theme rebuilds the map", () => {
    const { rerender, unmount } = render(<MapLibreMap {...baseProps} />);

    // Simulate the parent's one-shot viewport init: center on the GPS fix.
    const first = asMap(instances[0]);
    first.setCenter([-123.12, 49.28]);
    first.setZoom(12);

    rerender(<MapLibreMap {...baseProps} dark />);
    expect(instances).toHaveLength(2);
    expect(first.removed).toBe(true);

    const second = asMap(instances[1]);
    expect(second.options.center).toEqual([-123.12, 49.28]);
    expect(second.options.zoom).toBe(12);

    // The carry-over is one-shot: a plain unmount must not resurrect it.
    unmount();
    expect(instances).toHaveLength(2);
  });
});

// Wiring guard for the rainfall overlay: the FeatureCollection RainfallMapInner
// builds must reach a geojson source the map actually holds — added once, then
// updated in place via setData for subsequent steps/refetches. The conversion
// itself is rainfallGeoJson's job; this pins the prop → source seam.
describe('MapLibreMap rainfall overlay wiring', () => {
  beforeEach(() => {
    instances.length = 0;
  });

  const fc = (value: number) => ({
    type: 'FeatureCollection' as const,
    features: [
      {
        type: 'Feature' as const,
        id: 0,
        properties: { value },
        geometry: {
          type: 'Polygon' as const,
          coordinates: [[[114.1, 22.3], [114.2, 22.3], [114.2, 22.4], [114.1, 22.4], [114.1, 22.3]]],
        },
      },
    ],
  });

  it('renders without rainfall: no source installed', () => {
    render(<MapLibreMap {...baseProps} />);
    expect(asMap(instances[0]).getSource('hko-rainfall')).toBeNull();
  });

  it('first rainfall adds source + fill layer; later rainfall flows through setData', () => {
    const first = fc(1.5);
    const { rerender } = render(<MapLibreMap {...baseProps} rainfall={first} />);

    const map = asMap(instances[0]);
    const source = map.getSource('hko-rainfall') as
      | { data?: unknown; setDataCalls: unknown[] }
      | null;
    expect(source).not.toBeNull();
    expect(source?.data).toBe(first);
    const layer = map.layers.find((l) => l.id === 'hko-rainfall');
    expect(layer?.type).toBe('fill');

    // A new step / refetch hands down a fresh FeatureCollection object: the
    // effect must update the existing source, not re-add it.
    const second = fc(2.5);
    rerender(<MapLibreMap {...baseProps} rainfall={second} />);
    expect(source?.setDataCalls).toEqual([second]);
    expect(map.layers.filter((l) => l.id === 'hko-rainfall')).toHaveLength(1);
  });

  it('rainfall → undefined removes the overlay (wet→dry refetch)', () => {
    // Rain ends mid-session: the next nowcast refetch resolves a dry
    // (grid-null) payload, the prop flips to undefined. The overlay must be
    // torn down — stale wet cells under the "no rain" chip would be the
    // exact misread the chip exists to fix.
    const { rerender } = render(<MapLibreMap {...baseProps} rainfall={fc(1.5)} />);
    const map = asMap(instances[0]);
    expect(map.getSource('hko-rainfall')).not.toBeNull();

    rerender(<MapLibreMap {...baseProps} rainfall={undefined} />);
    expect(map.getSource('hko-rainfall')).toBeNull();
    expect(map.getLayer('hko-rainfall')).toBeFalsy();
  });
});

// Wiring guard for the tap-to-inspect pair: the dot marker and its anchored
// readout popup must behave as ONE indicator — created together, re-anchored
// in place on a new tap (nothing accumulates), removed together on close,
// and re-created on the replacement map after a theme rebuild.
describe('MapLibreMap tap-to-inspect marker wiring', () => {
  beforeEach(() => {
    instances.length = 0;
    markers.length = 0;
    popups.length = 0;
  });

  it('inspectMarker renders one marker + one popup at the point, with the callout portaled in', () => {
    render(
      <MapLibreMap {...baseProps} inspectMarker={[114.2, 22.3]} inspectCallout={<span>readout</span>} />,
    );

    expect(markers).toHaveLength(1);
    const marker = markers[0] as InstanceType<typeof FakeMarker>;
    expect(marker.lngLat).toEqual([114.2, 22.3]);
    expect(marker.addedTo).toBe(asMap(instances[0]));

    expect(popups).toHaveLength(1);
    const popup = popups[0] as InstanceType<typeof FakePopup>;
    expect(popup.lngLat).toEqual([114.2, 22.3]);
    expect(popup.addedTo).toBe(asMap(instances[0]));
    // Map taps are the new-point gesture and the chip has its own close
    // button: neither MapLibre default may interfere.
    expect(popup.options.closeOnClick).toBe(false);
    expect(popup.options.closeButton).toBe(false);
    // The portal has flushed the callout into the popup's content node.
    expect(popup.content?.textContent).toContain('readout');
  });

  it('a changed coordinate moves the SAME pair — the old indicator is gone', () => {
    const { rerender } = render(<MapLibreMap {...baseProps} inspectMarker={[114.2, 22.3]} />);
    rerender(<MapLibreMap {...baseProps} inspectMarker={[113.5, 22.9]} />);

    expect(markers).toHaveLength(1);
    expect((markers[0] as InstanceType<typeof FakeMarker>).lngLat).toEqual([113.5, 22.9]);
    expect(popups).toHaveLength(1);
    expect((popups[0] as InstanceType<typeof FakePopup>).lngLat).toEqual([113.5, 22.9]);
  });

  it('closing (inspectMarker unset) removes both halves of the indicator', () => {
    const { rerender } = render(<MapLibreMap {...baseProps} inspectMarker={[114.2, 22.3]} />);
    rerender(<MapLibreMap {...baseProps} />);

    expect((markers[0] as InstanceType<typeof FakeMarker>).removed).toBe(true);
    expect((popups[0] as InstanceType<typeof FakePopup>).removed).toBe(true);
  });

  it('a theme rebuild re-creates the pair on the replacement map at the same spot', () => {
    const { rerender } = render(<MapLibreMap {...baseProps} inspectMarker={[114.2, 22.3]} />);
    rerender(<MapLibreMap {...baseProps} dark inspectMarker={[114.2, 22.3]} />);

    expect(instances).toHaveLength(2);
    // The stale pair died with the outgoing map...
    expect((markers[0] as InstanceType<typeof FakeMarker>).removed).toBe(true);
    expect((popups[0] as InstanceType<typeof FakePopup>).removed).toBe(true);
    // ...and the rebuilt map carries the indicator at the unchanged point.
    expect((markers[1] as InstanceType<typeof FakeMarker>).addedTo).toBe(asMap(instances[1]));
    expect((markers[1] as InstanceType<typeof FakeMarker>).lngLat).toEqual([114.2, 22.3]);
    expect((popups[1] as InstanceType<typeof FakePopup>).addedTo).toBe(asMap(instances[1]));
  });
});
