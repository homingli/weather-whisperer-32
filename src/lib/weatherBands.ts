// Display band tables for the CurrentWeather stat chips (UV + AQHI).
// Extracted so the parent's quiet-shelf labels and the chips' segmented
// bars resolve the same band from the same source.

import { aqhiLevelFor, type AqhiLevel } from "@/lib/hko-aqhi";

/* ── UV index banding (WHO-aligned colors and exposure levels) ─────── */
export type UvBand = { max: number; bg: string; text: string; border: string; labelKey: string };

export const UV_BANDS: UvBand[] = [
  { max: 2,    bg: "#16a34a", text: "#ffffff", border: "#15803d", labelKey: "uv.low" },
  { max: 5,    bg: "#facc15", text: "#1a1a1a", border: "#ca8a04", labelKey: "uv.moderate" },
  { max: 7,    bg: "#f97316", text: "#ffffff", border: "#c2410c", labelKey: "uv.high" },
  { max: 10,   bg: "#dc2626", text: "#ffffff", border: "#991b1b", labelKey: "uv.veryHigh" },
  { max: 1000, bg: "#7c3aed", text: "#ffffff", border: "#5b21b6", labelKey: "uv.extreme" },
];

export function uvBandFor(uv: number | null): UvBand {
  if (uv == null) return { max: 0, bg: "transparent", text: "currentColor", border: "currentColor", labelKey: "uv.unavailable" };
  for (const b of UV_BANDS) if (uv <= b.max) return b;
  return UV_BANDS[UV_BANDS.length - 1];
}

/* ── AQHI banding (EPD health-risk categories) ─────────────────────── */
// Band VALUES (which index maps to which level) live solely in
// `aqhiLevelFor` (hko-aqhi.ts) — this table only attaches display colors
// and labels to each level, so the two can never drift. Serious is
// rendered maroon: past Very High red, matching EPD's 10+ escalation.
export type AqhiBand = { level: AqhiLevel; bg: string; labelKey: string };

export const AQHI_BANDS: AqhiBand[] = [
  { level: "low",       bg: "#16a34a", labelKey: "aqhi.low" },
  { level: "moderate",  bg: "#facc15", labelKey: "aqhi.moderate" },
  { level: "high",      bg: "#f97316", labelKey: "aqhi.high" },
  { level: "veryHigh",  bg: "#dc2626", labelKey: "aqhi.veryHigh" },
  { level: "serious",   bg: "#7f1d1d", labelKey: "aqhi.serious" },
];

/** Band lookup by level. The null branch is unreachable through the chip —
 *  it renders only when `aqhiIndex != null` — and exists for type
 *  completeness alongside `uvBandFor`. */
export function aqhiBandFor(index: number | null | undefined): AqhiBand {
  if (index == null) return { level: "low", bg: "transparent", labelKey: "aqhi.low" };
  const level = aqhiLevelFor(index);
  return AQHI_BANDS.find((b) => b.level === level) ?? AQHI_BANDS[AQHI_BANDS.length - 1];
}
