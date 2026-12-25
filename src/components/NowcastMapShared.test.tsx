// Tests for the nowcast map chrome shared by the HKO and MSC maps:
//
// MapLegend — starts collapsed as a gradient band pill (labels take no map
// space until asked for), expands to the labeled band card, and the card's
// title row collapses it again. Both states are buttons with 44px-class tap
// targets, so the toggle must be reachable by role/aria-label, not class.
//
// NowcastTimelineBar — the floating panel carries data-swiper-no-swipe on
// its ROOT, the hook MobileSwiperDeck's noSwipingSelector reads to keep
// every control inside it (slider drags, play taps, the step-label row's
// horizontal scroll) from being hijacked into a deck swipe. The bar is a
// compact glass panel the callers anchor at the map's bottom-left corner;
// it compacts to play + time + slider on phones (labels are sm+ only — the
// slider is the step selector there), so the play button and the time
// readout are the mobile-visible contract: 44px tap target, active step
// time always readable. jsdom ignores responsive CSS, so the label-row
// tests below cover both breakpoints' DOM.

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
  it('marks the whole panel as a no-swipe zone for the deck', () => {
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
    // attribute on the panel ROOT covers the play button, the slider's
    // drag surface, the label row's buttons AND the gaps between them.
    const panel = document.querySelector('[data-swiper-no-swipe]');
    expect(panel).not.toBeNull();
    for (const time of ['16:30', '17:00', '17:30']) {
      expect(panel!.textContent).toContain(time);
    }
    expect(panel!.querySelector('input[type="range"]')).not.toBeNull();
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

  it('keeps the play button at the repo 44px mobile tap target', () => {
    renderWithLanguage(
      <NowcastTimelineBar
        stepTimes={['16:30', '17:00', '17:30']}
        activeStepIndex={1}
        isPlaying={false}
        onTogglePlay={() => {}}
        onSelectStep={() => {}}
      />,
    );
    // The bar is the mobile map slide's single control row, so its primary
    // button must meet the same 44px floor as the map's basemap/refresh
    // controls (which carry min-h-11/min-w-11 for the same reason).
    const play = screen.getByRole('button', { name: /play/i });
    expect(play).toHaveClass('min-h-11');
    expect(play).toHaveClass('min-w-11');
  });

  it('shows the active step time in the non-button readout', () => {
    renderWithLanguage(
      <NowcastTimelineBar
        stepTimes={['16:30', '17:00', '17:30']}
        activeStepIndex={1}
        isPlaying={false}
        onTogglePlay={() => {}}
        onSelectStep={() => {}}
      />,
    );
    // The labels row is display:none below sm, so on phones this readout is
    // the ONLY place the active step time is legible — selector:'span'
    // targets it and skips the step-label buttons.
    expect(screen.getByText('17:00', { selector: 'span' })).toBeInTheDocument();
  });

  it('announces the step time through the slider, not a bare index', () => {
    renderWithLanguage(
      <NowcastTimelineBar
        stepTimes={['16:30', '17:00', '17:30']}
        activeStepIndex={1}
        isPlaying={false}
        onTogglePlay={() => {}}
        onSelectStep={() => {}}
      />,
    );
    // With the label row hidden on phones the slider is the only step
    // control a screen-reader user reaches — aria-valuetext must carry the
    // time so "timeline, 17:00" is announced instead of "timeline, 2".
    expect(screen.getByRole('slider')).toHaveAttribute('aria-valuetext', '17:00');
  });
});
