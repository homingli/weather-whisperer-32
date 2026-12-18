import { memo, useMemo } from "react";
import { CurrentWeather as CurrentWeatherType, HourlyForecast, DailyForecast } from "@/lib/weather";
import type { HeadlineInfo } from "@/lib/weather";
import { SENTINEL_THRESHOLD, QUIET } from "@/lib/constants";
import { Droplets, Sun, Droplet, Wind, Activity } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useUnits } from "@/contexts/UnitsContext";
import { formatPrecipitation, formatWindSpeed, precipitationUnitLabel } from "@/lib/units";
import { uvBandFor, aqhiBandFor } from "@/lib/weatherBands";
import { SunCycleProgress } from "./SunCycleProgress";
import { CurrentWeatherHero } from "./CurrentWeatherHero";
import { TempSummary } from "./TempSummary";
import { PrecipBar } from "./PrecipBar";
import { UvChip } from "./UvChip";
import { HumidityBar } from "./HumidityBar";
import { WindCompass } from "./WindCompass";
import { AqhiChip } from "./AqhiChip";
import { QuietShelf } from "./QuietShelf";
import type { QuietItem } from "./QuietShelf";

interface CurrentWeatherProps {
  weather: CurrentWeatherType;
  hourlyForecast: HourlyForecast[];
  dailyForecast?: DailyForecast;
  timezone?: string;
  /** Today's sunrise (computed locally — see useSunTimes/solar-times). */
  sunrise?: Date | string | number | null;
  /** Today's sunset (computed locally — see useSunTimes/solar-times). */
  sunset?: Date | string | number | null;
  /**
   * Headline source discriminator. The `weather-manager` decides whether
   * the headline icon + label come from HKO's icon taxonomy (HK + both
   * sources live) or from the WMO 4677 lookup on `weather.weatherCode`
   * (everywhere else + degraded cases). The field is always present on
   * the parent `WeatherData`; non-HK and partial paths pass
   * `{ source: 'om' }`.
   *
   * Optional in the prop signature for defensive rendering: the cold-start
   * `localStorage` seed can hold a snapshot from a previous app version
   * that didn't carry this field. `weather-manager` always writes it on a
   * live fetch, and the snapshot schema is bumped to v2 so old snapshots
   * are dropped on read; this optional + OM-default is a belt-and-braces
   * guard against future shape drift at this type boundary.
   */
  headline?: HeadlineInfo;
  /** Mobile-only swiper layout: tighter padding, centered hero with
   *  icon and apparent-temp side-by-side. */
  compact?: boolean;
  /** Tomorrow's sunrise (computed locally). Used as the night-span end on the
   *  sun-cycle strip once today's sunset has passed — without it the strip
   *  approximates with today's sunrise + 24h. */
  tomorrowSunrise?: Date | string | number | null;
}

/** Layout orchestrator: composes the hero card, sun-cycle strip, temp
 *  caption and stat widgets (split into sibling files). Owns only the
 *  attention/quiet-state computation that routes metrics between the full
 *  widget grid and the compact quiet shelf. */
export const CurrentWeather = memo(({ weather, hourlyForecast, dailyForecast, timezone, compact = false, headline, sunrise, sunset, tomorrowSunrise }: CurrentWeatherProps) => {
  const { t } = useLanguage();
  const { units } = useUnits();

  const isEmpty = weather.apparentTemperature < SENTINEL_THRESHOLD;

  const needsUmbrella = useMemo(() => {
    const isCurrentlyRaining = (weather.precipitation ?? 0) > 2;
    const next6Hours = hourlyForecast.slice(0, 6);
    const firstRainyHour = next6Hours.find(hour => hour.precipitationProbability >= 25);
    return isCurrentlyRaining || !!firstRainyHour;
  }, [weather, hourlyForecast]);

  const uvBand = useMemo(() => uvBandFor(weather.uvIndex), [weather.uvIndex]);
  const humidityPct = isEmpty ? 0 : Math.max(0, Math.min(100, weather.humidity));
  const windDeg = isEmpty ? 0 : weather.windDirection;

  /* Quiet shelf — metrics below their attention thresholds (QUIET in
     lib/constants) stay visible as compact, expanded rows. Empty data is a
     separate state (legacy grid with dashes). AQHI differs from the others:
     it renders only when data exists (HK-only metric), so a missing reading
     drops out of the shelf entirely instead of showing a permanent "—". */
  const aqhiBand = useMemo(() => aqhiBandFor(weather.aqhiIndex), [weather.aqhiIndex]);
  const quietItems = useMemo<QuietItem[]>(() => {
    if (isEmpty) return [];
    const mm = weather.precipitation ?? 0;
    const windUnit = units === 'us' ? t('unit.mph', 'mph') : t('unit.kmh', 'km/h');
    const items: QuietItem[] = [];
    if (mm < QUIET.PRECIP_MM) {
      items.push({ id: 'precip', Icon: Droplets, label: t('daily.precip'), value: `${formatPrecipitation(mm, units)} ${precipitationUnitLabel(units)}` });
    }
    if (weather.uvIndex == null || weather.uvIndex < QUIET.UV_MAX) {
      items.push({ id: 'uv', Icon: Sun, label: t('weather.uvIndex'), value: weather.uvIndex == null ? '—' : weather.uvIndex.toFixed(1) });
    }
    if (humidityPct >= QUIET.HUMIDITY_MIN && humidityPct <= QUIET.HUMIDITY_MAX) {
      items.push({ id: 'humidity', Icon: Droplet, label: t('weather.humidity'), value: `${Math.round(humidityPct)}%` });
    }
    if (weather.windSpeed < QUIET.WIND_KMH) {
      items.push({ id: 'wind', Icon: Wind, label: t('weather.wind'), value: `${formatWindSpeed(weather.windSpeed, units)} ${windUnit}` });
    }
    if (weather.aqhiIndex != null && weather.aqhiIndex <= QUIET.AQHI_MAX) {
      items.push({ id: 'aqhi', Icon: Activity, label: t('weather.aqhi'), value: `${weather.aqhiIndex} ${t(aqhiBand.labelKey)}` });
    }
    return items;
  }, [isEmpty, weather, humidityPct, units, t, aqhiBand]);
  const quietKeys = useMemo(() => new Set(quietItems.map((i) => i.id)), [quietItems]);
  // The full-widget grid renders while any metric needs attention. Count
  // only the four base metrics here: the raw `quietItems.length < 4` check
  // broke once AQHI joined the pool (3 base + AQHI quiet = 4 → grid hidden
  // while the fourth base metric still needed attention). A non-quiet AQHI
  // keeps the grid up through the explicit clause.
  const baseQuietCount = quietItems.filter((i) => i.id !== 'aqhi').length;
  const showWidgetGrid = baseQuietCount < 4
    || (weather.aqhiIndex != null && !quietKeys.has('aqhi'));

  return (
    <div
      className={`editorial-card ${compact ? 'overflow-x-hidden overflow-y-auto p-6 overscroll-contain' : 'overflow-hidden p-6 md:p-8 lg:p-10'}`}
    >
      {/* Sun-cycle progress strip — the active phase bar with time left
          until it ends. Sits above the hero so users see the daylight context
          before the temperature and conditions. */}
      <SunCycleProgress
        sunrise={sunrise}
        sunset={sunset}
        nextSunrise={tomorrowSunrise}
        timezone={timezone}
        needsUmbrella={needsUmbrella}
      />

      <CurrentWeatherHero weather={weather} headline={headline} compact={compact} />

      {/* Temperature caption — today's low/high plus the short-term trend
          ("3° warmer by 03:00 PM"). One muted line under the hero; the old
          full-width range bar was dropped because a position marker on a
          linear low→high axis can't tell pre-peak from post-peak — the
          hourly chart owns that job. Sits above the hairline rule that
          separates the hero from the stat widgets. */}
      <div className="cw-fade mt-4 md:mt-5">
        <TempSummary
          low={dailyForecast?.temperatureMin}
          high={dailyForecast?.temperatureMax}
          actual={weather.temperature}
          hourly={hourlyForecast}
          timezone={timezone}
          empty={isEmpty}
        />
      </div>

      <div className="cw-rule h-px editorial-rule my-6" />

      {/* Bottom section — full widgets for metrics that need attention.
          Quiet metrics (below QUIET thresholds) stay in the
          expanded shelf below: data present, nothing to act on. Empty
          data keeps the legacy 4-widget grid with dashes. */}
      {isEmpty ? (
        <div className={`grid gap-x-10 gap-y-6 cw-fade ${compact ? 'grid-cols-1' : 'md:grid-cols-2'}`}>
          <PrecipBar mm={weather.precipitation ?? 0} empty={isEmpty} units={units} />
          <UvChip uv={weather.uvIndex} band={uvBand} label={t('weather.uvIndex')} empty={isEmpty} />
          <HumidityBar pct={humidityPct} label={t('weather.humidity')} empty={isEmpty} />
          <WindCompass
            deg={windDeg}
            speed={weather.windSpeed}
            label={t('weather.wind')}
            empty={isEmpty}
            unitLabel={units === 'us' ? t('unit.mph', 'mph') : t('unit.kmh', 'km/h')}
            units={units}
          />
        </div>
      ) : (
        <>
          {showWidgetGrid && (
            <div className={`grid gap-x-10 gap-y-6 cw-fade ${compact ? 'grid-cols-1' : 'md:grid-cols-2'}`}>
              {!quietKeys.has('precip') && <PrecipBar mm={weather.precipitation ?? 0} empty={false} units={units} />}
              {!quietKeys.has('uv') && <UvChip uv={weather.uvIndex} band={uvBand} label={t('weather.uvIndex')} empty={false} />}
              {!quietKeys.has('humidity') && <HumidityBar pct={humidityPct} label={t('weather.humidity')} empty={false} />}
              {!quietKeys.has('wind') && (
                <WindCompass
                  deg={windDeg}
                  speed={weather.windSpeed}
                  label={t('weather.wind')}
                  empty={false}
                  unitLabel={units === 'us' ? t('unit.mph', 'mph') : t('unit.kmh', 'km/h')}
                  units={units}
                />
              )}
              {weather.aqhiIndex != null && !quietKeys.has('aqhi') && (
                <AqhiChip index={weather.aqhiIndex} band={aqhiBand} label={t('weather.aqhi')} station={weather.aqhiStation} />
              )}
            </div>
          )}
          {quietItems.length > 0 && (
            <div className="mt-6">
              <div className="cw-rule h-px editorial-rule mb-4" />
              <QuietShelf items={quietItems} groupLabel={t('quiet.shelfLabel')} />
            </div>
          )}
        </>
      )}
    </div>
  );
});

CurrentWeather.displayName = 'CurrentWeather';
