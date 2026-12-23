// Tests for the nowcast map chrome shared by the HKO and MSC maps:
//
// MapLegend — starts collapsed as a gradient band pill (labels take no map
// space until asked for), expands to the labeled band card, and the card's
// title row collapses it again. Both states are buttons with 44px-class tap
// targets, so the toggle must be reachable by role/aria-label, not class.
//
// NowcastTimelineBar — the horizontally-scrolling step-label row carries
// data-swiper-no-swipe, the hook MobileSwiperDeck's noSwipingSelector reads
// to keep the row's horizontal scroll from being hijacked into a deck swipe.

import { describe, it, expect, vi } from 'vitest';
import { LanguageProvider } from '@/contexts/LanguageProvider';
import { render, screen } from '@testing-library/react';
import userEvent, { PointerEventsCheckLevel } from '@testing-library/user-event';
import { MapLegend, NowcastTimelineBar } from './NowcastMapShared';

const BANDS = [
  { color: '#a0c4ff', label: '0.2 - 0.5' },
  { color: '#4facfe', label: '0.5 - 2' },
  { color: '#43e97b', label: '2 - 10' },
] as const;

function renderWithLanguage(ui: React.ReactElement) {
  return render(<LanguageProvider>{ui}</LanguageProvider>);
}

describe('MapLegend', () => {
  it('renders collapsed by default: a labeled toggle, no band labels', () => {
    renderWithLanguage(<MapLegend title="Rainfall (mm)" bands={BANDS} />);

    const toggle = screen.getByRole('button', { name: /show legend/i });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    // Collapsed shows the gradient preview, not the per-band labels —
    // the pill's whole point is leaving map viewport to the rain cells.
    expect(screen.queryByText('0.2 - 0.5')).not.toBeInTheDocument();
    // One segment per band in the strip.
    expect(toggle.querySelectorAll('[aria-hidden="true"] span')).toHaveLength(BANDS.length);
  });

  it('expands to the labeled band card on tap, collapsing via the title row', async () => {
    const user = userEvent.setup({ pointerEventsCheck: PointerEventsCheckLevel.Never });
    renderWithLanguage(<MapLegend title="Rainfall (mm)" bands={BANDS} />);

    await user.click(screen.getByRole('button', { name: /show legend/i }));

    expect(screen.getByText('Rainfall (mm)')).toBeInTheDocument();
    for (const { label } of BANDS) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
    expect(screen.getByRole('button', { name: /hide legend/i })).toHaveAttribute(
      'aria-expanded',
      'true',
    );

    await user.click(screen.getByRole('button', { name: /hide legend/i }));

    expect(screen.queryByText('0.2 - 0.5')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /show legend/i })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
  });

  it('keeps both toggle states at the repo 44px mobile tap target', async () => {
    const user = userEvent.setup({ pointerEventsCheck: PointerEventsCheckLevel.Never });
    renderWithLanguage(<MapLegend title="Rainfall (mm)" bands={BANDS} />);
    expect(screen.getByRole('button', { name: /show legend/i })).toHaveClass('min-h-11');

    // The expanded card's title row is the collapse control — also tapped
    // on mobile, so it carries the same 44px floor.
    await user.click(screen.getByRole('button', { name: /show legend/i }));
    expect(screen.getByRole('button', { name: /hide legend/i })).toHaveClass('min-h-11');
  });
});

describe('NowcastTimelineBar', () => {
  it('marks the step-label scroll row as a no-swipe zone for the deck', () => {
    renderWithLanguage(
      <NowcastTimelineBar
        stepTimes={['16:30', '17:00', '17:30']}
        activeStepIndex={1}
        isPlaying={false}
        onTogglePlay={() => {}}
        onSelectStep={() => {}}
      />,
    );
    // MobileSwiperDeck's noSwipingSelector matches by closest(), so the
    // attribute on the scroll container covers its buttons AND the gaps
    // between them.
    const row = document.querySelector('[data-swiper-no-swipe]');
    expect(row).not.toBeNull();
    expect(row!.querySelectorAll('button')).toHaveLength(3);
  });

  it('selecting a step reports its index and the active label is announced', async () => {
    const user = userEvent.setup({ pointerEventsCheck: PointerEventsCheckLevel.Never });
    const onSelectStep = vi.fn();
    renderWithLanguage(
      <NowcastTimelineBar
        stepTimes={['16:30', '17:00', '17:30']}
        activeStepIndex={1}
        isPlaying={false}
        onTogglePlay={() => {}}
        onSelectStep={onSelectStep}
      />,
    );

    await user.click(screen.getByRole('button', { name: '17:30' }));
    expect(onSelectStep).toHaveBeenCalledWith(2);
    expect(screen.getByRole('button', { name: '17:00' })).toHaveAttribute('aria-current', 'true');
  });
});
