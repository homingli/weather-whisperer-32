import { useEffect, useState } from 'react';
import type { RefObject } from 'react';
import { useIsMobile } from '@/hooks/useIsMobile';

/** The desktop gate opens this far below the viewport bottom. */
const MAP_ROOT_MARGIN = '0px 0px 200px 0px';

/**
 * Decides when a nowcast map shell may mount its inner MapLibre map
 * (RainfallMapInner / MSCRainfallMapInner). Mounting costs a WebGL context
 * and a MapLibre scene, which used to land inside the start-up task while
 * the map sat on an off-screen deck slide or below the fold.
 *
 * Two gates, ANDed:
 * - `mount` (the shell's `mount` prop, default true) is the caller's gate.
 *   Index drives it from the deck's slide-change event on mobile.
 * - The viewport gate. Mobile deck: the deck clips its off-screen slides, so
 *   an IntersectionObserver can never report them — `mount` alone decides.
 *   Desktop grid: the area mounts on first approach (MAP_ROOT_MARGIN), or on
 *   the first Tab keydown: focus moves without scrolling, and a gated card
 *   has nothing focusable, so on a short window a keyboard user could never
 *   bring the map into the margin.
 *
 * Without an IntersectionObserver the viewport gate is open from the first
 * render: it degrades to the old always-mount behaviour, never to a map that
 * cannot appear. The card and header are not gated — only the inner map.
 */
export function useMapMountGate(mount: boolean, areaRef: RefObject<HTMLElement | null>): boolean {
  const isMobile = useIsMobile();
  // "Approached" = the area came within MAP_ROOT_MARGIN, or the user started
  // navigating by keyboard.
  const [approached, setApproached] = useState(() => typeof IntersectionObserver === 'undefined');

  useEffect(() => {
    if (isMobile || approached) return;
    const area = areaRef.current;
    if (!area) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setApproached(true);
      },
      { rootMargin: MAP_ROOT_MARGIN },
    );
    observer.observe(area);
    // Opening on any Tab (not only one aimed at the map) is the point: the
    // controls must exist by the time focus gets there, and a gated card
    // gives focus nothing to land on.
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Tab') setApproached(true);
    };
    document.addEventListener('keydown', onKey);
    // `approached` in the deps cleans both up on the first hit; the other two
    // cover a breakpoint flip and the unmount.
    return () => {
      observer.disconnect();
      document.removeEventListener('keydown', onKey);
    };
  }, [isMobile, approached, areaRef]);

  return mount && (isMobile || approached);
}
