import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { LanguageProvider } from '@/contexts/LanguageProvider';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RainfallMap } from './RainfallMap';
import { writeNowcastCache } from '@/lib/nowcastCache';

// The inner map is MapLibre + the rainfall pipeline. The gate only decides
// whether it mounts, so a marker stands in for it.
vi.mock('./RainfallMapInner', () => ({
  default: () => <div data-testid="rainfall-map-inner" />,
}));

// jsdom's matchMedia stub is a "wide viewport" (src/test/setup.ts). Let the
// mobile-deck case flip the layout without a real MediaQueryList.
const layout = vi.hoisted(() => ({ isMobile: false }));
vi.mock('@/hooks/useIsMobile', () => ({ useIsMobile: () => layout.isMobile }));

function renderMap(mount?: boolean) {
  const ui = (mountProp: boolean | undefined) => (
    <LanguageProvider>
      <RainfallMap mount={mountProp} />
    </LanguageProvider>
  );
  const view = render(ui(mount));
  return {
    container: view.container,
    rerender: (next: boolean | undefined) => view.rerender(ui(next)),
  };
}

/** Let effects run and the mocked lazy chunk resolve. */
const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });

type Recorded = {
  callback: IntersectionObserverCallback;
  options?: IntersectionObserverInit;
  observe: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
};

/** Replaces IntersectionObserver with a recorder: every instance lands in the
 *  returned array so a test can fire its callback by hand. Restored after the
 *  test (unstubGlobals in vite.config.ts). */
function stubIntersectionObserver(): Recorded[] {
  const instances: Recorded[] = [];
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe = vi.fn();
      disconnect = vi.fn();
      constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
        instances.push({ callback, options, observe: this.observe, disconnect: this.disconnect });
      }
    },
  );
  return instances;
}

const report = (observer: Recorded, isIntersecting: boolean) =>
  act(async () => {
    observer.callback(
      [{ isIntersecting } as IntersectionObserverEntry],
      {} as IntersectionObserver,
    );
  });

describe('RainfallMap mount gate', () => {
  beforeEach(() => {
    // Fresh cache: the shell hands the cached rows straight to the inner map,
    // so only the gate can hold it back.
    writeNowcastCache(
      [{ endTime: '2026-12-13 08:00', lat: 22.3, lon: 114.17, value: 1.5 }],
      '2026-12-13 08:00',
      0,
    );
  });

  afterEach(() => {
    layout.isMobile = false;
  });

  it('holds the inner map back while mount is false', async () => {
    const { container } = renderMap(false);

    await settle();

    expect(screen.queryByTestId('rainfall-map-inner')).not.toBeInTheDocument();
    expect(container.querySelector('.rainfall-map-area [aria-hidden="true"]')).toBeInTheDocument();
  });

  it('mounts the inner map with mount true', async () => {
    // jsdom has no IntersectionObserver: the viewport gate must fail open.
    renderMap(true);

    expect(await screen.findByTestId('rainfall-map-inner')).toBeInTheDocument();
  });

  it('desktop: mounts once the map area is approached, then stops observing', async () => {
    const observers = stubIntersectionObserver();
    const { container } = renderMap();
    expect(screen.queryByTestId('rainfall-map-inner')).not.toBeInTheDocument();

    const observer = observers[0];
    expect(observer.options).toEqual({ rootMargin: '0px 0px 200px 0px' });
    expect(observer.observe).toHaveBeenCalledWith(container.querySelector('.rainfall-map-area'));

    await report(observer, false);
    expect(screen.queryByTestId('rainfall-map-inner')).not.toBeInTheDocument();

    await report(observer, true);
    expect(await screen.findByTestId('rainfall-map-inner')).toBeInTheDocument();
    expect(observer.disconnect).toHaveBeenCalled();
  });

  it('desktop: a Tab key opens the gate before the card is scrolled to', async () => {
    // Tab moves focus without scrolling, and the gated card has nothing
    // focusable: on a short window a keyboard user could never bring the map
    // into the margin. Other keys do not open it.
    stubIntersectionObserver();
    renderMap();
    await settle();

    fireEvent.keyDown(document, { key: 'ArrowDown' });
    await settle();
    expect(screen.queryByTestId('rainfall-map-inner')).not.toBeInTheDocument();

    await userEvent.tab();

    expect(await screen.findByTestId('rainfall-map-inner')).toBeInTheDocument();
  });

  it('mobile deck: mount alone opens the gate, no observer is created', async () => {
    // The deck clips its off-screen slides, so an IntersectionObserver would
    // never report the map slide. Index flips `mount` as the deck approaches.
    const observers = stubIntersectionObserver();
    layout.isMobile = true;
    const { rerender } = renderMap(false);
    await settle();

    expect(screen.queryByTestId('rainfall-map-inner')).not.toBeInTheDocument();
    expect(observers).toHaveLength(0);

    rerender(true);
    expect(await screen.findByTestId('rainfall-map-inner')).toBeInTheDocument();
    expect(observers).toHaveLength(0);
  });
});

describe('RainfallMap auto-load (no "Load Map" prompt)', () => {
  afterEach(() => {
    window.localStorage.clear();
  });

  it('renders the inner with no cache and no prompt', async () => {
    // The prompt gated a ~2.7 MB raw CSV; the function now streams only
    // value>0 rows (KB-sized when dry) and the 15-min localStorage cache +
    // HEAD probe make repeat opens instant, so the map auto-loads like the
    // MSC map does. The inner takes over loading/fallback states.
    window.localStorage.clear();
    render(
      <LanguageProvider>
        <RainfallMap mount={true} />
      </LanguageProvider>,
    );

    expect(await screen.findByTestId('rainfall-map-inner')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /load map/i })).not.toBeInTheDocument();
  });

  it('keeps the shell map area swipeable (no-swipe arrives with the live map)', async () => {
    // The shell must not re-introduce the deck-swipe trap: Swiper's
    // noSwipingSelector matches ANCESTORS, so a shell-level `no-swipe` would
    // defeat the inner's deliberate swipeable-during-load window — a slow
    // download would lock the user onto the slide. The inner is mocked here,
    // so absence at shell level is the whole assertion.
    window.localStorage.clear();
    const { container } = render(
      <LanguageProvider>
        <RainfallMap mount={true} />
      </LanguageProvider>,
    );
    await settle();

    expect(container.querySelector('.rainfall-map-area.no-swipe')).not.toBeInTheDocument();
  });

  it('shell stays swipeable even on a fresh cache hit', async () => {
    // Same ancestor-matching hazard as above, on the cache-hit path.
    writeNowcastCache(
      [{ endTime: '2026-12-13 08:00', lat: 22.3, lon: 114.17, value: 1.5 }],
      '2026-12-13 08:00',
      0,
    );
    const { container } = render(
      <LanguageProvider>
        <RainfallMap mount={true} />
      </LanguageProvider>,
    );
    await settle();

    expect(container.querySelector('.rainfall-map-area.no-swipe')).not.toBeInTheDocument();
  });
});
