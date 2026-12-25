import { describe, it, expect, vi } from 'vitest';
import { isGridQueryKey, PERSIST_SCHEMA_VERSION } from './queryPersistence';

describe('isGridQueryKey', () => {
  it('matches the full-map grid query', () => {
    expect(isGridQueryKey(['hkoGriddedRainfallNowcast'])).toBe(true);
  });

  it('matches the district-crop grid query (quantized lat/lon payload)', () => {
    expect(isGridQueryKey(['hkoLocalRainNowcast', 22282, 114158])).toBe(true);
  });

  it('does not match weather or unrelated queries', () => {
    expect(isGridQueryKey(['weather-unified', 'tc', 22.28, 114.16])).toBe(false);
    expect(isGridQueryKey(['hkoLocalRainNowcastX'])).toBe(false);
    expect(isGridQueryKey([])).toBe(false);
    expect(isGridQueryKey([42])).toBe(false);
  });
});

describe('schema v2 legacy sweep', () => {
  it('drops the v1 storage key on load', async () => {
    // v1 snapshots can carry a JSON-round-tripped RainGrid whose typed
    // arrays became {0:...} objects — the poison isGridQueryKey now keeps
    // out of the persister. The sweep makes sure such an entry never
    // restores into the v2 schema.
    window.localStorage.setItem('weather-rq-cache-v1', '{"buster":"v1"}');
    vi.resetModules();
    await import('./queryPersistence');
    expect(window.localStorage.getItem('weather-rq-cache-v1')).toBeNull();
    expect(PERSIST_SCHEMA_VERSION).toBe('v2');
  });
});
