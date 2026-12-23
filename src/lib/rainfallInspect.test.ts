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
});
