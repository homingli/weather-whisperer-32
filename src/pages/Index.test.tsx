import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { ReactNode } from 'react';
import { act, render, screen } from '@testing-library/react';
import Index from './Index';
import { TIMING } from '@/lib/constants';
import type { HourlyForecast, WeatherData } from '@/lib/weather';

// Page-level wiring test. Every data hook and every child is replaced by a
// recorder or a no-op, so what stays under test is what Index hands to the
// hero and the hourly chart — the hero's umbrella hint and the chart both
// starve when the page passes a stand-in instead of the payload.
const { state, Nothing } = vi.hoisted(() => ({
  Nothing: () => null,
  state: {
    isMobile: false,
    weather: undefined as WeatherData | undefined,
    hero: [] as Array<{ hourlyForecast: unknown }>,
    chart: [] as Array<{ forecast: unknown }>,
  },
}));

vi.mock('@/hooks/useIsMobile', () => ({ useIsMobile: () => state.isMobile }));
vi.mock('@/hooks/useWeatherWithProgress', () => ({
  useWeatherWithProgress: () => ({
    data: state.weather,
    isLoading: false,
    error: null,
    refetch: vi.fn(),
    isFetching: false,
  }),
}));
vi.mock('@/hooks/useSelectedCity', () => ({
  useSelectedCity: () => ({
    // Hong Kong: inside the HKO coverage box, so the full layout renders.
    selectedCity: { name: 'Hong Kong', latitude: 22.3193, longitude: 114.1694, country: 'Hong Kong' },
    recentCities: [],
    isLocating: false,
    handleCitySelect: vi.fn(),
  }),
}));
vi.mock('@/hooks/useWarningChangeDetector', () => ({
  useWarningChangeDetector: () => ({ added: [], removed: [] }),
}));
vi.mock('@/hooks/useNextHoliday', () => ({ useNextHoliday: () => null }));
vi.mock('@/hooks/useNowcastAutoLoad', () => ({ useNowcastAutoLoad: vi.fn() }));
vi.mock('@/hooks/usePwaInstall', () => ({
  usePwaInstall: () => ({ deferredPrompt: null, isInstalled: false, install: vi.fn() }),
}));
vi.mock('@/lib/devWarningSimulator', () => ({
  useDevSimulatedWarnings: () => [],
  useDevBaselineNonce: () => 0,
}));
vi.mock('sonner', () => ({ toast: vi.fn() }));

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ language: 'en', t: (key: string) => key }),
  formatString: (template: string) => template,
}));
vi.mock('@/contexts/ThemeContext', () => ({
  useTheme: () => ({ setSunLocation: vi.fn() }),
}));

// Native-only wiring on the mobile line.
vi.mock('@/contexts/UnitsContext', () => ({ useUnits: () => ({ units: 'metric' }) }));
vi.mock('@/lib/widget-bridge', () => ({ syncWeatherWidget: vi.fn() }));

vi.mock('@/components/CurrentWeather', () => ({
  CurrentWeather: (props: { hourlyForecast: unknown }) => {
    state.hero.push({ hourlyForecast: props.hourlyForecast });
    return <div data-testid="hero" />;
  },
}));
vi.mock('@/components/HourlyForecast', () => ({
  HourlyForecast: (props: { forecast: unknown }) => {
    state.chart.push({ forecast: props.forecast });
    return <div data-testid="hourly-chart" />;
  },
}));
// The real deck needs swiper's DOM measurements; a passthrough keeps the
// slide order Index relies on.
vi.mock('@/components/MobileSwiperDeck', () => ({
  MobileSwiperDeck: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
}));
vi.mock('@/components/DailyForecast', () => ({ DailyForecast: Nothing }));
vi.mock('@/components/RainfallMap', () => ({ RainfallMap: Nothing }));
vi.mock('@/components/MSCRainfallMap', () => ({ MSCRainfallMap: Nothing }));
vi.mock('@/components/SettingsMenu', () => ({ SettingsMenu: Nothing }));
vi.mock('@/components/WeatherBanners', () => ({ WeatherBanners: Nothing }));
vi.mock('@/components/WeatherAlerts', () => ({ WeatherAlerts: Nothing }));
vi.mock('@/components/HolidayBadge', () => ({ HolidayBadge: Nothing }));
vi.mock('@/components/HolidayConfetti', () => ({ HolidayConfetti: Nothing }));
vi.mock('@/components/CitySearch', () => ({ CitySearch: Nothing }));
vi.mock('@/components/AtAGlance', () => ({ AtAGlance: Nothing }));
vi.mock('@/components/RainStartBanner', () => ({ RainStartBanner: Nothing }));
vi.mock('@/components/FetchingStatus', () => ({ FetchingStatus: Nothing }));

const HOURLY: HourlyForecast[] = [0, 1, 2].map((hour) => ({
  time: new Date(Date.UTC(2026, 11, 20, hour)),
  temperature: 18,
}) as HourlyForecast);

/** Hourly is `undefined` when a source sends none (HKO-only fallback). */
const weatherWith = (hourly: HourlyForecast[] | undefined): WeatherData =>
  ({
    headline: { source: 'om' },
    current: {},
    hourly,
    timezone: 'Asia/Hong_Kong',
  }) as unknown as WeatherData;

describe('Index hourly wiring', () => {
  beforeEach(() => {
    state.hero.length = 0;
    state.chart.length = 0;
    state.isMobile = false;
    state.weather = weatherWith(HOURLY);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('desktop hands the hourly payload to the chart and the hero', async () => {
    render(<Index />);
    await screen.findByTestId('hourly-chart');

    // Same array, not a copy: memo() on both children keys on its identity.
    expect(state.chart.at(-1)?.forecast).toBe(HOURLY);
    expect(state.hero.at(-1)?.hourlyForecast).toBe(HOURLY);
  });

  it('mobile deck hands the hourly payload over once the deck is armed', async () => {
    state.isMobile = true;
    // Safari ships no requestIdleCallback — pin the flat-timer arm path.
    vi.stubGlobal('requestIdleCallback', undefined);
    vi.useFakeTimers();
    render(<Index />);
    // Let the mocked lazy chunks resolve.
    await act(async () => {});

    // Slide 1 is live at once; the chart slide still holds its skeleton.
    expect(state.hero.at(-1)?.hourlyForecast).toBe(HOURLY);
    expect(screen.queryByTestId('hourly-chart')).not.toBeInTheDocument();

    await act(async () => {
      vi.advanceTimersByTime(TIMING.DECK_ARM_FALLBACK_MS);
    });

    expect(screen.getByTestId('hourly-chart')).toBeInTheDocument();
    expect(state.chart.at(-1)?.forecast).toBe(HOURLY);
  });

  it('a missing hourly payload degrades to one shared empty list', async () => {
    state.weather = weatherWith(undefined);
    render(<Index />);
    await screen.findByTestId('hourly-chart');

    expect(state.chart.at(-1)?.forecast).toEqual([]);
    expect(state.hero.at(-1)?.hourlyForecast).toBe(state.chart.at(-1)?.forecast);
  });
});
