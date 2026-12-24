// Tap-to-inspect readout for the HKO gridded rainfall map (RainfallMapInner):
// one tapped coordinate → district name + rain rate + "when will it rain"
// verdict for the nearest grid cell. Pure — the component owns language,
// "now" and rendering; this module owns the geography and semantics.
//
// Unit note: the grid stores HALF-HOURLY ACCUMULATED mm (the source CSV's
// column header is "Half-hourly Nowcast Accumulated Rainfall (mm)"), but
// people ask "how heavy is the rain" in mm/h — the readout converts by ×2
// so the chip speaks intensity, not accumulation.

import { type RainGrid, SNAP_RADIUS_DEG, hkoStepEndToEpoch, sampleRainGridAt } from './rainfallGrid';
import { computeRainStart, HKO_STEP_MIN, type RainStartStatus, type RainStep } from './rain-start';
import { findNearestDistrict } from './hko-stations';

/**
 * A district name is only shown while the tap plausibly sits INSIDE that
 * district. The nowcast grid covers the whole PRD, and nearest-centroid
 * matching degrades gracefully inside HK (~2-4 km between district
 * centroids) but lies outside it — a Shenzhen tap must not read "North
 * District". Beyond this radius every HK district centroid is too far for
 * the label to be truthful, so the chip drops the name segment.
 */
const DISTRICT_NAME_MAX_KM = 5;

/** Grid mm (half-hourly accumulation) → mm/h rain rate. */
function stepMmToRate(mm: number): number {
  return mm * 2;
}

export interface RainCellInspection {
  /** Nearest HK district in the requested language, null when the tap is
   *  too far from every district centroid (PRD taps outside HK). */
  district: string | null;
  /** Rain rate at `activeStep`'s cell, mm/h (grid mm × 2). */
  rateMmPerHour: number;
  /**
   * "When will it rain here" verdict, computed over the cell's full
   * nowcast series — always anchored to now, independent of which step
   * the timeline is scrubbed to. Null when every window has already
   * closed (stale grid) or none parses.
   */
  verdict: {
    status: RainStartStatus;
    /** Minutes from now until rain starts ('rain-expected' only). */
    startsInMinutes?: number;
    /** Grid-covered forward horizon in whole hours (≥ 1), for the
     *  "no rain in the next {n} h" phrasing. Floored, not ceiled, so the
     *  claim never outruns the data: a grid covering 100 min says "next
     *  1 h", not a rounded-up 2. */
    horizonHours: number;
  } | null;
}

/**
 * The nowcast box the CURRENT pane's payload covers. NOT the wet-cell
 * lattice: the wire payload carries only rain rows (the cropper and the
 * full-mode proxy both drop zeros), so on a dry day the lattice shrinks to
 * wherever rain already falls while the product still authoritatively
 * covers its whole box. The caller derives it from what is on screen —
 * crop pane: user location ± NOWCAST_CROP_SPAN_DEG (the same square
 * api/nowcast.ts crops); full pane: PRD_BOUNDS.
 *
 * Known sub-cell edge (accepted): the server keeps crop cells whose CENTERS
 * are within ±NOWCAST_CROP_SPAN_DEG, while the box claims the full square —
 * a rim tap whose true nearest cell center sits just outside the crop reads
 * 0.0 dry here while the full grid may have rain in that cell ~1 km away.
 * Sub-cell at HKO resolution; not worth a second fetch for a readout.
 */
export interface RainCoverageBox {
  minLat: number;
  maxLat: number;
  minLon: number;
  maxLon: number;
}

/**
 * Inspect the grid cell nearest to (lat, lon) for the tap-to-inspect
 * readout. Returns null when the point falls outside the nowcast domain —
 * there is no honest cell to describe.
 *
 * Domain rule, in order: a wet-lattice hit samples the real cell; a
 * lattice MISS inside `coverage` still answers — the missing lattice rows
 * are HKO-published zeros (dry), not gaps, so the honest readout is
 * 0.0 mm/h plus the no-rain verdict over the grid's own time horizon;
 * outside `coverage` (and always when `coverage` is null) the tap stays
 * dead rather than inventing an answer.
 *
 * The hit/miss boundary is honest, not lattice-flattered: the snap is
 * capped at SNAP_RADIUS_DEG (~half a real cell), so a tap far from every
 * wet cell misses and falls through to the coverage fallback instead of
 * claiming a far rain patch's rate. (nearestIndexWithinDomain's default
 * tolerance derives from the sparse wet lattice's own spacing and can
 * balloon on dry days — the rain-start merge keeps that legacy behavior,
 * this path must not.)
 */
export function inspectRainCell(
  grid: RainGrid,
  lat: number,
  lon: number,
  activeStep: number,
  lang: 'en' | 'tc',
  now: number = Date.now(),
  coverage: RainCoverageBox | null = null,
): RainCellInspection | null {
  let sampled = sampleRainGridAt(grid, lat, lon, SNAP_RADIUS_DEG);
  if (!sampled) {
    const inCoverage =
      coverage !== null &&
      lat >= coverage.minLat && lat <= coverage.maxLat &&
      lon >= coverage.minLon && lon <= coverage.maxLon;
    if (!inCoverage) return null;
    // Dry-by-publication: zeros across every step. computeRainStart below
    // turns this into the no-rain verdict with the grid's time horizon.
    sampled = new Float32Array(grid.stepCount);
  }

  const step = Math.max(0, Math.min(activeStep, grid.stepCount - 1));

  // Same window construction as seriesFromNowcastGrid, from the already-
  // sampled values (one nearest-cell search serves both rate and verdict).
  const windows: RainStep[] = [];
  for (let s = 0; s < grid.stepCount; s++) {
    const end = hkoStepEndToEpoch(grid.stepEndTimesRaw[s] ?? '');
    if (end === null) continue;
    windows.push({ startMs: end - HKO_STEP_MIN * 60_000, endMs: end, mm: sampled[s] });
  }

  const forecast = windows.length > 0
    ? computeRainStart({ nowcast: windows, now })
    : null;

  const district = findNearestDistrict(lat, lon, lang);

  // "No rain" carries its horizon claim only while the data backs a whole
  // hour: a grid expiring in 10 minutes must not read "no rain in the next
  // 1 h" (the next publish can contradict it within minutes). Sub-hour
  // no-rain grids degrade to the rate-only readout; rain-expected and
  // raining-now verdicts never state hours, so they always survive.
  const subHourNoRain = forecast?.status === 'no-rain' && forecast.horizonMinutes < 60;

  return {
    district: district && district.distance <= DISTRICT_NAME_MAX_KM ? district.name : null,
    rateMmPerHour: stepMmToRate(sampled[step]),
    verdict: forecast && !subHourNoRain
      ? {
          status: forecast.status,
          startsInMinutes: forecast.startsInMinutes,
          // Floored, not ceiled: a grid covering 100 min claims "next
          // 1 h", never a rounded-up 2 the data doesn't back.
          horizonHours: Math.max(1, Math.floor(forecast.horizonMinutes / 60)),
        }
      : null,
  };
}
