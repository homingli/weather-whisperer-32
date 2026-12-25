/**
 * React Query persistence — serialize the query cache to localStorage so
 * a tab refresh doesn't always trigger a full network re-fetch. The
 * cold-start snapshot in `useWeatherWithProgress` still seeds React
 * Query on first paint; the persister kicks in on subsequent reloads
 * within `PERSIST_SCHEMA_VERSION`'s `maxAge`.
 *
 * Constraints:
 *  - Weather queries are bound to `[language, lat, lon]` query keys; the
 *    cached query for the user's exact selected city will be reused on
 *    reload, avoiding the post-reload FetchingStatus flash.
 *  - Bump `PERSIST_SCHEMA_VERSION` whenever the cached client's shape
 *    changes; TanStack compares it against `buster` in App.tsx and drops
 *    the cache on mismatch (one-line upgrade, no manual purge).
 *  - localStorage isn't a great place for multi-megabyte blobs; estimate
 *    size per-query before issuing the full serialize so we don't allocate
 *    a multi-MB string we'd then drop on the floor.
 */

import {
  PersistedClient,
  Persister,
} from '@tanstack/query-persist-client-core';

export const PERSIST_SCHEMA_VERSION = 'v2';
const STORAGE_KEY = `weather-rq-cache-${PERSIST_SCHEMA_VERSION}`;
const MAX_BYTES = 512 * 1024;
// v2 bump reason: v1 entries may contain the nowcast RainGrid whose typed
// arrays JSON-round-trip into {0:...} objects (see isGridQueryKey). Drop
// the old key once so no poisoned snapshot restores into the new schema.
const LEGACY_STORAGE_KEY = 'weather-rq-cache-v1';
if (typeof window !== 'undefined') {
  try {
    window.localStorage.removeItem(LEGACY_STORAGE_KEY);
  } catch {
    // Disabled storage — nothing to sweep.
  }
}

/**
 * Query keys whose data carries RainGrid typed arrays (Float64Array cell
 * lattices, Float32Array values): `['hkoGriddedRainfallNowcast']` (the full
 * map, RainfallMapInner) and `['hkoLocalRainNowcast', lat, lon]` (the
 * district crop, nowcastLocal.ts / useNowcastAutoLoad).
 *
 * JSON persistence turns typed arrays into `{0: ...}` objects. The restored
 * grid still PAINTS — the GeoJSON conversion indexes numerically — but every
 * `.length` consumer silently breaks: `nearestIndexWithinDomain` reads
 * `arr.length` (undefined → `hi = NaN` → the binary search never runs →
 * `best = 0`), so tap-to-inspect resolves every tap as out-of-domain and the
 * readout never appears. These queries already have a JSON-safe persistence
 * layer of their own (nowcastCache v3 stores LZString rows; the grid is
 * rebuilt with real typed arrays on mount), so excluding them here costs
 * nothing and keeps the query cache JSON-clean.
 */
const GRID_QUERY_KEY_PREFIXES: readonly string[] = [
  'hkoGriddedRainfallNowcast',
  'hkoLocalRainNowcast',
];

export function isGridQueryKey(queryKey: readonly unknown[]): boolean {
  const head = queryKey[0];
  return typeof head === 'string' && GRID_QUERY_KEY_PREFIXES.includes(head);
}

export const persister: Persister = {
  persistClient: async (client: PersistedClient) => {
    try {
      // Estimate before serialize. The bulk of PersistedClient is each
      // query's `state.data`; summing those individually caps per-call
      // allocation at MAX_BYTES and short-circuits before the final
      // concatenated stringify. A small fixed overhead per query accounts
      // for queryKey + queryHash + state metadata.
      //
      // v5 PersistedClient nests the dehydrate payload under `clientState`
      // ({ buster, timestamp, clientState: { queries, mutations } }) —
      // iterating `client.queries` would be a silent no-op (undefined is
      // not iterable, the throw lands in the catch below, and nothing is
      // ever persisted).
      let bytes = 64; // buster + timestamp + clientState overhead
      for (const q of client.clientState.queries) {
        bytes += JSON.stringify(q.queryKey).length + 128;
        if (q.state.data !== undefined) {
          bytes += JSON.stringify(q.state.data).length;
        }
        if (bytes > MAX_BYTES) {
          // Bail before final serialize — we already know we're over budget.
          return;
        }
      }
      const json = JSON.stringify(client);
      localStorage.setItem(STORAGE_KEY, json);
    } catch {
      // Storage quota / disabled storage — swallow (dev logging handled in
      // restoreClient below; persist failures are mostly benign).
    }
  },
  restoreClient: async () => {
    try {
      const json = localStorage.getItem(STORAGE_KEY);
      if (!json) return undefined;
      return JSON.parse(json) as PersistedClient;
    } catch (err) {
      // Disabled storage / parse error / stale schema. Log in dev only so
      // prod stays quiet but a CI re-run or local repro can inspect.
      if (import.meta.env.DEV) {
        console.debug('[queryPersist] restore failed', err);
      }
      return undefined;
    }
  },
  removeClient: async () => {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Disabled storage — ignore.
    }
  },
};
