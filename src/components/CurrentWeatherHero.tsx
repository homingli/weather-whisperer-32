import { useMemo } from "react";
import { CurrentWeather as CurrentWeatherType, getWeatherIconNode, weatherDescriptionKey, getHKOIconNode, hkoDescriptionKey } from "@/lib/weather";
import type { HeadlineInfo } from "@/lib/weather";
import type { LucideIcon } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useUnits } from "@/contexts/UnitsContext";
import { formatHeroTemperature } from "@/lib/units";
import { SENTINEL_THRESHOLD } from "@/lib/constants";

/**
 * Resolve the headline icon + label key from the discriminator. The HKO
 * path uses the icon's day/night built into the code (50 ↔ 70, etc.), so
 * callers don't pass `isDay` for HKO; the WMO path falls through to the
 * existing `getWeatherIconNode(code, isDay)` lookup that already handles
 * day/night variants.
 */
function headlineIconAndLabel(
  headline: HeadlineInfo,
  weather: CurrentWeatherType,
): { Icon: LucideIcon; labelKey: string } {
  if (headline.source === 'hko' && headline.hkoIconCode != null) {
    return {
      Icon: getHKOIconNode(headline.hkoIconCode),
      labelKey: hkoDescriptionKey(headline.hkoIconCode),
    };
  }
  return {
    Icon: getWeatherIconNode(weather.weatherCode, weather.isDay),
    labelKey: weatherDescriptionKey(weather.weatherCode),
  };
}

/** Module-scope so the useMemo sees a stable reference. */
const HEADLINE_DEFAULT_OM: HeadlineInfo = { source: 'om' };

interface CurrentWeatherHeroProps {
  weather: CurrentWeatherType;
  /**
   * Headline source discriminator (see `CurrentWeatherProps.headline` in
   * CurrentWeather.tsx for the cold-start defensiveness rationale).
   */
  headline?: HeadlineInfo;
  /** Mobile-only swiper layout: tighter padding, centered hero with
   *  icon and apparent-temp side-by-side. */
  compact?: boolean;
}

/**
 * Hero card: the feels-like kicker, the apparent-temperature numeral, and
 * the headline icon + conditions label. Compact mode (mobile swiper) puts
 * icon and numeral side-by-side, centered; desktop uses a 2-col grid.
 */
export function CurrentWeatherHero({ weather, headline, compact = false }: CurrentWeatherHeroProps) {
  const { t } = useLanguage();
  const { units } = useUnits();

  const resolvedHeadline: HeadlineInfo = headline ?? HEADLINE_DEFAULT_OM;
  const headlineRender = useMemo(
    () => headlineIconAndLabel(resolvedHeadline, weather),
    [resolvedHeadline, weather],
  );
  const Icon = headlineRender.Icon;

  return (
    <div>
      {/* Feels-like kicker above the hero so the big number is read as apparent temperature. */}
      <p className="cw-fade kicker text-muted-foreground mb-2 text-center">
        {t('weather.feelsLike')}
      </p>

      {compact ? (
        <div className="flex flex-col gap-6">
          <div className="flex items-center justify-center gap-6">
            <span
              className="inline-flex items-center justify-center text-[4.5rem] sm:text-[6.875rem] leading-none select-none text-foreground"
              role="img"
              aria-label={t(headlineRender.labelKey)}
            >
              {/* Icon height tracks the h1 floor (72px on narrow viewports
                  so it doesn't dwarf the numeral; 110px on sm+ to match the
                  hero scale). */}
              <Icon className="h-[72px] w-[72px] sm:h-[110px] sm:w-[110px]" strokeWidth={1.25} />
            </span>
            <div className="overflow-hidden min-w-0">
              {/* Clamp(72px, 22vw, 140px) — the previous uncapped `text-[22vw]`
                  scaled to ~169px on a 768px tablet and clipped the right edge
                  of the card. 140px is the largest size that still fits the
                  icon + numerals side-by-side in the available card width. */}
              <h1 className="cw-rise block font-display text-[clamp(72px,22vw,140px)] leading-[0.85] font-light tracking-[-0.04em]">
                {formatHeroTemperature(weather.apparentTemperature, units, SENTINEL_THRESHOLD)}
              </h1>
            </div>
          </div>
          <p className="cw-fade text-center font-display italic text-xl text-muted-foreground">
            {t(headlineRender.labelKey)}
          </p>
        </div>
      ) : (
        <header className="grid gap-6 md:grid-cols-[auto_auto] md:items-center md:justify-center md:text-center">
          <div className="overflow-hidden min-w-0">
            <h1 className="cw-rise block font-display text-[clamp(80px,14vw,160px)] leading-[0.85] font-light tracking-[-0.04em]">
              {formatHeroTemperature(weather.apparentTemperature, units, SENTINEL_THRESHOLD)}
            </h1>
          </div>
          <div className="cw-fade flex flex-col gap-3 max-w-xs">
            <span
              className="inline-flex items-center justify-center text-foreground leading-none select-none"
              role="img"
              aria-label={t(headlineRender.labelKey)}
            >
              <Icon className="h-16 w-16 md:h-20 md:w-20" strokeWidth={1.25} />
            </span>
            <p className="font-display text-2xl md:text-3xl italic font-light leading-tight">
              {t(headlineRender.labelKey)}
            </p>
          </div>
        </header>
      )}
    </div>
  );
}
