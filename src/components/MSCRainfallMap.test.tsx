import { describe, it, expect, vi } from 'vitest';
import { LanguageProvider } from '@/contexts/LanguageProvider';
import { act, render, screen } from '@testing-library/react';
import { MSCRainfallMap } from './MSCRainfallMap';

// MapLibre + the WMS tile pipeline; the gate only decides whether it mounts.
vi.mock('./MSCRainfallMapInner', () => ({
  default: () => <div data-testid="msc-map-inner" />,
}));

function renderMap(mount?: boolean) {
  const ui = (mountProp: boolean | undefined) => (
    <LanguageProvider>
      <MSCRainfallMap mount={mountProp} />
    </LanguageProvider>
  );
  const view = render(ui(mount));
  return { rerender: (next: boolean | undefined) => view.rerender(ui(next)) };
}

describe('MSCRainfallMap mount gate', () => {
  it('waits for mount before mounting the inner map', async () => {
    // Same gate as the HKO map (useMapMountGate), wired separately here.
    const { rerender } = renderMap(false);
    // Give the mocked chunk a tick to resolve: a gate that leaks would show.
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
    expect(screen.queryByTestId('msc-map-inner')).not.toBeInTheDocument();

    rerender(true);
    expect(await screen.findByTestId('msc-map-inner')).toBeInTheDocument();
  });
});
