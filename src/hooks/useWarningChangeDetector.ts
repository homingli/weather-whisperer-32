import { useState } from 'react';
import type { HKOWarning } from '@/lib/hko-types';

export interface WarningDiff {
  added: HKOWarning[];
  removed: HKOWarning[];
}

const EMPTY_DIFF: WarningDiff = { added: [], removed: [] };

/**
 * Pure diff: returns the warnings that became active (added) or stopped being
 * active (removed) when moving from `prev` to `current`. Warnings with
 * `actionCode === 'CANCEL'` (uppercase — what the HKO warnsum feed actually
 * returns, compared case-insensitively) are treated as not-active.
 */
export function diffWarnings(
  prev: { codes: Set<string>; byCode: Map<string, HKOWarning> } | null,
  current: HKOWarning[] | undefined,
): { next: { codes: Set<string>; byCode: Map<string, HKOWarning> }; diff: WarningDiff } {
  if (!current) {
    return { next: { codes: new Set(), byCode: new Map() }, diff: { added: [], removed: [] } };
  }

  const active = current.filter(w => w.actionCode?.toUpperCase() !== 'CANCEL');
  const codes = new Set(active.map(w => w.code));
  const byCode = new Map(active.map(w => [w.code, w] as const));

  if (!prev) {
    return { next: { codes, byCode }, diff: { added: [], removed: [] } };
  }

  const added: HKOWarning[] = [];
  for (const w of active) {
    if (!prev.codes.has(w.code)) added.push(w);
  }

  const removed: HKOWarning[] = [];
  for (const code of prev.codes) {
    if (!codes.has(code)) {
      const prevWarning = prev.byCode.get(code);
      removed.push(
        prevWarning ?? ({
          code,
          name: code,
          actionCode: 'Cancel',
          issueTime: '',
          updateTime: '',
        } as HKOWarning),
      );
    }
  }

  return { next: { codes, byCode }, diff: { added, removed } };
}

/**
 * Detects HKO warning set changes between successive polls. Returns the
 * warnings that became newly active (`added`) and the warnings that stopped
 * being active (`removed`).
 *
 * - First non-undefined render is treated as the baseline — no diff is emitted.
 * - Passing a different `resetKey` resets the baseline (use this on city
 *   switches so we don't treat the new city's warning set as "added").
 * - The hook only emits a state change when the diff is non-empty, so renders
 *   with no changes return the previous result without re-rendering consumers.
 *
 * The diff is computed in a render-phase state adjustment (React's
 * "adjust state when a prop changes" pattern): the snapshot converges after
 * one re-render and the effect-free shape keeps refs out of render scope.
 * An empty diff keeps the previous WarningDiff identity, so consumers that
 * depend on the result don't re-render on unchanged polls.
 */
export function useWarningChangeDetector(
  warnings: HKOWarning[] | undefined,
  resetKey?: string | number,
): WarningDiff {
  const [snapshot, setSnapshot] = useState(() => ({
    key: resetKey,
    warnings: undefined as HKOWarning[] | undefined,
    baseline: null as { codes: Set<string>; byCode: Map<string, HKOWarning> } | null,
    diff: EMPTY_DIFF,
  }));

  if (snapshot.key !== resetKey || snapshot.warnings !== warnings) {
    setSnapshot(() => {
      const baseline = snapshot.key === resetKey ? snapshot.baseline : null;
      if (warnings === undefined) {
        return { key: resetKey, warnings: undefined, baseline: null, diff: EMPTY_DIFF };
      }
      const { next, diff } = diffWarnings(baseline, warnings);
      return {
        key: resetKey,
        warnings,
        baseline: next,
        diff: diff.added.length > 0 || diff.removed.length > 0 ? diff : snapshot.diff,
      };
    });
  }

  return snapshot.diff;
}