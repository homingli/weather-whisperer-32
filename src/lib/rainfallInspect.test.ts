import { describe, it, expect } from 'vitest';
import { buildRainGrid, type CellRow, type RainGrid } from './rainfallGrid';
import { inspectRainCell } from './rainfallInspect';

// 2×2 grid over Kowloon with two observed 30-min steps (buildRainGrid
// drops fully-dry steps, so there is no 16:00 step here):
//   step 0 (15:00–15:30]: (22.300,114.200) wet 1.5 mm
//   step 1 (16:00–16:30]: (22.318,114.220) wet 2.0 mm
// Step windows are chosen against NOW = 15:20 HKT, so step 0 straddles
// "now" (raining-now probe) and step 1 lies ahead (rain-expected probe).
const NOW = Date.parse('2026-09-17T15:20:00+08:00');

function gridFrom(rows: CellRow[]): RainGrid {
  const grid = buildRainGrid(rows);
  if (!grid) throw new Error('fixture rows must build a grid');
  return grid;
}

const kowloonGrid = gridFrom([
  { endTime: '202609171530', lat: 22.3, lon: 114.2, value: 1.5 },
  { endTime: '202609171630', lat: 22.318, lon: 114.22, value: 2.0 },
]);

// A wet cell far inland (≈ Zhaoqing) — inside a PRD-domain grid but > 5 km
// from every HK district centroid, so no district name may be claimed.
const prdGrid = gridFrom([
  { endTime: '202609171530', lat: 22.9, lon: 113.5, value: 1.0 },
]);

describe('inspectRainCell', () => {
  it('returns null for a point outside the nowcast domain', () => {
    expect(inspectRainCell(kowloonGrid, 22.5, 114.0, 0, 'en', NOW)).toBeNull();
    // A Vancouver tap against the PRD grid, same rule.
    expect(inspectRainCell(prdGrid, 49.28, -123.12, 0, 'en', NOW)).toBeNull();
  });

  it('converts the half-hourly mm of the active step to mm/h (×2)', () => {
    const wet = inspectRainCell(kowloonGrid, 22.3, 114.2, 0, 'en', NOW);
    expect(wet?.rateMmPerHour).toBeCloseTo(3.0);

    // Same cell at the later step: no wet row read as 0 mm → dry.
    const dry = inspectRainCell(kowloonGrid, 22.3, 114.2, 1, 'en', NOW);
    expect(dry?.rateMmPerHour).toBe(0);
  });

  it('clamps an out-of-range activeStep to the last step', () => {
    const wet = inspectRainCell(kowloonGrid, 22.318, 114.22, 99, 'en', NOW);
    expect(wet?.rateMmPerHour).toBeCloseTo(4.0);
  });

  it('names the nearest district in the requested language', () => {
    // (22.3, 114.2) sits between Kowloon City and Kwun Tong; Kwun Tong's
    // centroid is the nearer one.
    expect(inspectRainCell(kowloonGrid, 22.3, 114.2, 0, 'en', NOW)?.district).toBe('Kwun Tong');
    expect(inspectRainCell(kowloonGrid, 22.3, 114.2, 0, 'tc', NOW)?.district).toBe('觀塘');
  });

  it('drops the district name for in-domain taps far from every HK district', () => {
    const inspect = inspectRainCell(prdGrid, 22.9, 113.5, 0, 'en', NOW);
    expect(inspect).not.toBeNull();
    expect(inspect?.district).toBeNull();
  });

  it('straddling wet window → raining-now, grid-scoped horizon', () => {
    const verdict = inspectRainCell(kowloonGrid, 22.3, 114.2, 0, 'en', NOW)?.verdict;
    expect(verdict?.status).toBe('raining-now');
    expect(verdict?.startsInMinutes).toBeUndefined();
    // Last step ends 16:30; now is 15:20 → 70 min → floored to 1 whole
    // hour, so the "next {n} h" claim never outruns the data.
    expect(verdict?.horizonHours).toBe(1);
  });

  it('future wet window → rain-expected with minutes until start', () => {
    const verdict = inspectRainCell(kowloonGrid, 22.318, 114.22, 0, 'en', NOW)?.verdict;
    expect(verdict?.status).toBe('rain-expected');
    // The wet window opens at 16:00, ten... forty minutes from 15:20.
    expect(verdict?.startsInMinutes).toBe(40);
  });

  it('never-wet in-domain cell → no-rain', () => {
    // (22.318, 114.200) sits inside the 2×2 domain but has no wet row.
    const verdict = inspectRainCell(kowloonGrid, 22.318, 114.2, 1, 'en', NOW)?.verdict;
    expect(verdict?.status).toBe('no-rain');
    expect(verdict?.horizonHours).toBe(1);
  });

  it('rate follows the active step while the verdict stays anchored to now', () => {
    const inspect = inspectRainCell(kowloonGrid, 22.318, 114.22, 1, 'en', NOW);
    expect(inspect?.rateMmPerHour).toBeCloseTo(4.0); // wet at the painted step…
    expect(inspect?.verdict?.status).toBe('rain-expected'); // …but not yet raining.
  });

  it('fully closed windows (stale grid) → rate only, no verdict', () => {
    const stale = Date.parse('2026-09-17T20:00:00+08:00');
    const inspect = inspectRainCell(kowloonGrid, 22.3, 114.2, 0, 'en', stale);
    expect(inspect?.rateMmPerHour).toBeCloseTo(3.0);
    expect(inspect?.verdict).toBeNull();
  });

  it('sub-hour no-rain horizon → rate only, no "next {n} h" claim', () => {
    // Last window ends 16:30; 15:55 leaves a 35-min horizon — too short
    // for an honest "next {n} h" claim.
    const late = Date.parse('2026-09-17T15:55:00+08:00');
    const inspect = inspectRainCell(kowloonGrid, 22.3, 114.2, 0, 'en', late);
    expect(inspect?.rateMmPerHour).toBeCloseTo(3.0);
    expect(inspect?.verdict).toBeNull();
  });

  it('sub-hour rain-expected verdict survives (it states minutes, not hours)', () => {
    const late = Date.parse('2026-09-17T15:55:00+08:00');
    const verdict = inspectRainCell(kowloonGrid, 22.318, 114.22, 0, 'en', late)?.verdict;
    // Wet window opens 16:00 — five minutes out.
    expect(verdict?.status).toBe('rain-expected');
    expect(verdict?.startsInMinutes).toBe(5);
  });

  // ── Coverage-box fallback: the dry-day lattice miss ──
  // The wire payload carries only wet cells, so a tap over dry HK misses the
  // lattice entirely (both wet lat rows sit ~0.02° apart around 22.30-22.318,
  // both lon rows around 114.200-114.220). Inside the coverage box that is
  // HKO-published dry, not a gap: the readout must answer 0.0 mm/h + no-rain
  // instead of silently not rendering.

  it('lattice miss inside the coverage box → honest no-rain answer', () => {
    // (22.34, 114.16): outside wet-lattice snapping on BOTH axes (> 0.015°
    // from every wet lat and lon), squarely inside a Kowloon coverage box.
    const inspect = inspectRainCell(kowloonGrid, 22.34, 114.16, 0, 'en', NOW, {
      minLat: 22.2, maxLat: 22.4, minLon: 114.1, maxLon: 114.3,
    });
    expect(inspect).not.toBeNull();
    expect(inspect?.rateMmPerHour).toBe(0);
    expect(inspect?.verdict?.status).toBe('no-rain');
    // Last step ends 16:30; now 15:20 → 70 min → floored to 1 h.
    expect(inspect?.verdict?.horizonHours).toBe(1);
  });

  it('coverage fallback keeps the sub-hour rule: short horizon → rate only', () => {
    const late = Date.parse('2026-09-17T15:55:00+08:00');
    const inspect = inspectRainCell(kowloonGrid, 22.34, 114.16, 0, 'en', late, {
      minLat: 22.2, maxLat: 22.4, minLon: 114.1, maxLon: 114.3,
    });
    expect(inspect?.rateMmPerHour).toBe(0);
    expect(inspect?.verdict).toBeNull();
  });

  it('lattice miss outside the coverage box (or with no box) stays dead', () => {
    // Inside Kowloon but the pane's box is elsewhere (e.g. a different crop).
    expect(inspectRainCell(kowloonGrid, 22.34, 114.16, 0, 'en', NOW, {
      minLat: 22.9, maxLat: 23.0, minLon: 113.4, maxLon: 113.6,
    })).toBeNull();
    // No coverage supplied → legacy behavior.
    expect(inspectRainCell(kowloonGrid, 22.34, 114.16, 0, 'en', NOW)).toBeNull();
  });

  it('coverage fallback never overrides a wet-lattice hit', () => {
    // Same box, but the tap snaps to the wet cell: real 1.5 mm → 3.0 mm/h.
    const inspect = inspectRainCell(kowloonGrid, 22.3, 114.2, 0, 'en', NOW, {
      minLat: 22.2, maxLat: 22.4, minLon: 114.1, maxLon: 114.3,
    });
    expect(inspect?.rateMmPerHour).toBeCloseTo(3.0);
    expect(inspect?.verdict?.status).toBe('raining-now');
  });

  it('coverage fallback drops the district name when the tap is far from HK', () => {
    // PRD-centered box, tap near Zhaoqing — > 5 km from every HK district
    // centroid, so the chip may show rate + verdict but no name.
    const inspect = inspectRainCell(prdGrid, 22.9, 113.5, 0, 'en', NOW, {
      minLat: 22.8, maxLat: 23.0, minLon: 113.4, maxLon: 113.6,
    });
    expect(inspect).not.toBeNull();
    expect(inspect?.district).toBeNull();
  });

  it('sparse-lattice snap is capped: a tap 0.05° from a lone wet row misses', () => {
    // Two wet rows 0.6° apart → legacy spacing-derived tolerance would be
    // 0.3°, letting a tap 0.05° (~5.5 km) from the southern row claim that
    // row's 6.0 mm/h. The SNAP_RADIUS_DEG cap forces a miss; inside the
    // coverage box the honest answer is the dry fallback. Steps: southern
    // row straddles NOW (raining-now), northern row ends 16:30 so the
    // fallback's zero-series horizon clears the 60-min sub-hour floor.
    const sparseGrid = gridFrom([
      { endTime: '202609171530', lat: 22.0, lon: 114.2, value: 3.0 },
      { endTime: '202609171630', lat: 22.6, lon: 114.2, value: 1.0 },
    ]);
    const box = { minLat: 21.9, maxLat: 22.7, minLon: 114.1, maxLon: 114.3 };

    const nearMiss = inspectRainCell(sparseGrid, 22.05, 114.2, 0, 'en', NOW, box);
    expect(nearMiss?.rateMmPerHour).toBe(0);
    expect(nearMiss?.verdict?.status).toBe('no-rain');
    // Last step ends 16:30; now 15:20 → 70 min → floored to 1 h.
    expect(nearMiss?.verdict?.horizonHours).toBe(1);

    // The exact cell still hits and keeps its real rate.
    const exact = inspectRainCell(sparseGrid, 22.0, 114.2, 0, 'en', NOW, box);
    expect(exact?.rateMmPerHour).toBeCloseTo(6.0);
    expect(exact?.verdict?.status).toBe('raining-now');
  });
});
