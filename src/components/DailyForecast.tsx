import { DailyForecast as DailyForecastType, getWeatherIconNode, weatherDescriptionKey } from "@/lib/weather";
import { addDays } from "date-fns";
import { Droplets } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useUnits } from "@/contexts/UnitsContext";
import { formatTemperature, formatWindSpeed, windSpeedUnitLabel } from "@/lib/units";
import { STRONG_WIND_GUST_KMH } from "@/lib/constants";
import { translatePsr } from "@/lib/hko-weather";
import { getDateTimeFormatter, formatInTimezone, appLocale } from "@/lib/utils";
import { useMemo, useCallback, memo, useRef } from "react";
import { ShareForecastButton } from "@/components/ShareForecastButton";
import {
  Bar,
  BarChart,
  Cell,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

interface DailyForecastProps {
  forecast: DailyForecastType[];
  timezone?: string;
  /** Display name of the selected city — used by the share button. */
  cityName?: string;
  /** Deep-link URL (origin + this location's coords) for the share button. */
  shareUrl?: string;
}

function ymdInTimezone(date: Date, timeZone: string): string {
  if (!(date instanceof Date) || isNaN(date.getTime())) return "";
  return getDateTimeFormatter("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function tomorrowYmdInTimezone(timeZone: string): string {
  const today = ymdInTimezone(new Date(), timeZone);
  if (!today) return "";
  const [y, m, d] = today.split("-").map(Number);
  const noon = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const next = addDays(noon, 1);
  return getDateTimeFormatter("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(next);
}

export const DailyForecast = memo(({ forecast, timezone, cityName, shareUrl }: DailyForecastProps) => {
  const { language, t } = useLanguage();
  const { units } = useUnits();
  const tz = timezone || Intl.DateTimeFormat().resolvedOptions().timeZone;
  const root = useRef<HTMLDivElement>(null);

  const formatDayLine1 = useCallback(
    (inputDate: Date | string): string => {
      const dayDate = inputDate instanceof Date ? inputDate : new Date(inputDate);
      if (isNaN(dayDate.getTime())) return "";

      // Timezone math first, plain values only — the compiler supports only
      // simple computation inside try blocks, so the conditionals compare
      // after the fallible calls have settled. The catch returns, so these
      // are definitely assigned past the try.
      let dayYmd: string;
      let todayYmd: string;
      let tomorrowYmd: string;
      try {
        dayYmd = ymdInTimezone(dayDate, tz);
        todayYmd = ymdInTimezone(new Date(), tz);
        tomorrowYmd = tomorrowYmdInTimezone(tz);
      } catch {
        return "";
      }

      if (dayYmd && dayYmd === todayYmd) return t("daily.today");
      if (dayYmd && dayYmd === tomorrowYmd) return t("daily.tomorrow");

      try {
        return formatInTimezone(dayDate, appLocale(language), {
          timeZone: tz,
          weekday: "short",
        });
      } catch {
        return "";
      }
    },
    [tz, t, language]
  );

  const formatDayLine2 = useCallback(
    (inputDate: Date | string): string => {
      const dayDate = inputDate instanceof Date ? inputDate : new Date(inputDate);
      if (isNaN(dayDate.getTime())) return "";
      return formatInTimezone(dayDate, appLocale(language), {
        timeZone: tz,
        month: "numeric",
        day: "numeric",
      });
    },
    [tz, language]
  );

  const { chartData, yDomainMin, yDomainMax } = useMemo(() => {
    const allTemps = forecast.flatMap((d) => [d.temperatureMin, d.temperatureMax]);
    const weekMin = Math.min(...allTemps);
    const weekMax = Math.max(...allTemps);
    const pad = 2;
    const yMin = weekMin - pad;
    const yMax = weekMax + pad;

    const rows = forecast.map((day, index) => {
      // Keep chart data in metric scale (°C). The Y-axis is hidden, but
      // bar heights and gradient stops are calibrated against metric
      // thresholds (red-hot, yellow-warm, blue-cool). Converting the data
      // to °F would stretch the chart domain and shift the gradient stops
      // so every bar reads as solid red. Instead, labels convert at the
      // edge via `formatTemperature` / `formatWindSpeed`, accepting a
      // small label-vs-position offset (the °F value sits at the °C tick
      // mark) — visually acceptable for a hidden-axis chart.
      const low = Math.round(day.temperatureMin);
      const high = Math.round(day.temperatureMax);
      const showPSR = day.precipitationProbabilityRaw;
      const showPercentage = !showPSR && day.precipitationProbabilityMax > 0;
      return {
        index,
        temperatureRange: [low, high],
        temperatureMin: low,
        temperatureMax: high,
        weatherCode: day.weatherCode,
        windSpeedMax: Math.round(day.windSpeedMax),
        windDirectionDominant: day.windDirectionDominant,
        // Raw km/h / index — converted at the label layer like the temps.
        windGustMax: day.windGustMax,
        uvIndexMax: day.uvIndexMax,
        precipLabel: showPSR
          ? translatePsr(day.precipitationProbabilityRaw, language as 'en' | 'tc')
          : showPercentage
            ? `${day.precipitationProbabilityMax}%`
            : null,
        line1: formatDayLine1(day.date),
        line2: formatDayLine2(day.date),
      };
    });

    return { chartData: rows, yDomainMin: yMin, yDomainMax: yMax };
  }, [forecast, formatDayLine1, formatDayLine2, language]);

  // The sr-only gust/UV columns render only when the week carries that data
  // — snapshots written before the fields existed keep the original table.
  const hasGustData = forecast.some((d) => d.windGustMax != null);
  const hasUvData = forecast.some((d) => d.uvIndexMax != null);

  // Entrance animation handled by @keyframes in src/index.css
  // (.df-rule, .df-chart) under @media (prefers-reduced-motion: no-preference).

  return (
    <div ref={root} className="editorial-card p-6 md:p-8 flex flex-col h-[420px]">
      <div className="flex items-baseline justify-between gap-4">
        <h3 className="kicker text-muted-foreground font-display leading-7">
          {t("daily.title")}
        </h3>
        <div className="flex items-center gap-2">
          <span className="kicker text-muted-foreground/60 leading-5">
            {t('daily.lookAhead')}
          </span>
          <ShareForecastButton cityName={cityName ?? ''} days={forecast} timezone={timezone} url={shareUrl} />
        </div>
      </div>

      <div className="df-rule h-px editorial-rule mt-3 mb-4" />

      <div className="grid grid-cols-7 mb-4 text-center">
        {chartData.map((row) => {
          const day = forecast[row.index];
          const Icon = getWeatherIconNode(day.weatherCode, true);
          return (
            <div key={row.index} className="flex flex-col items-center gap-1 min-w-0 px-0.5">
              {/* w-full pins children to the 1fr cell so truncate can engage —
                  without it, content-sized children (e.g. "Tomorrow", "Med Low")
                  paint over the neighboring column at 320–390 px. */}
              <div className="flex w-full flex-col items-center leading-tight min-w-0">
                <span className="truncate max-w-full text-[0.8125rem] font-medium text-muted-foreground">
                  {row.line1}
                </span>
                <span className="truncate max-w-full text-[0.6875rem] font-medium text-muted-foreground/70">
                  {row.line2}
                </span>
              </div>
              <span
                className="inline-flex items-center justify-center text-foreground leading-none"
                role="img"
                aria-label={t(weatherDescriptionKey(day.weatherCode))}
              >
                <Icon className="h-8 w-8 md:h-9 md:w-9" strokeWidth={1.25} />
              </span>
              {row.precipLabel && (
                <div className="flex w-full min-w-0 items-center justify-center gap-0.5 text-xs leading-tight text-weather-rain">
                  <Droplets className="h-3.5 w-3.5 shrink-0" aria-hidden />
                  <span className="truncate max-w-full">{row.precipLabel}</span>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="df-chart flex-1 min-h-0 w-full min-w-0 touch-pan-y" aria-label={t('daily.chartLabel')} role="img">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={chartData}
            margin={{ top: 0, right: 8, left: 0, bottom: 8 }}
            barCategoryGap="18%"
          >
            <defs>
              {chartData.map((row) => {
                const height = row.temperatureMax - row.temperatureMin;
                const h = height === 0 ? 0.1 : height;
                const y1 = (row.temperatureMax - yDomainMin) / h;
                const y2 = (row.temperatureMax - yDomainMax) / h;
                return (
                  <linearGradient
                    key={`grad-${row.index}`}
                    id={`dailyTempRange-${row.index}`}
                    x1="0"
                    y1={y1}
                    x2="0"
                    y2={y2}
                  >
                    <stop offset="0%" stopColor="hsl(var(--weather-rain))" />
                    <stop offset="50%" stopColor="hsl(var(--weather-sunny))" />
                    <stop offset="100%" stopColor="hsl(var(--destructive))" />
                  </linearGradient>
                );
              })}
            </defs>
            <XAxis
              dataKey="index"
              type="category"
              orientation="top"
              axisLine={false}
              tickLine={false}
              tick={false}
              height={0}
              interval={0}
            />
            <YAxis
              hide
              domain={[yDomainMin, yDomainMax]}
            />
            <Tooltip
              cursor={{ fill: "hsl(var(--muted) / 0.15)" }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const row = payload[0].payload as (typeof chartData)[number];
                if (!row) return null;
                return (
                  <div
                    className="rounded-none border border-border bg-card px-3 py-2 text-sm shadow-md"
                    style={{
                      backgroundColor: "hsl(var(--card))",
                      border: "1px solid hsl(var(--border))",
                    }}
                  >
                    <p className="font-medium text-foreground mb-1">
                      {row.line1} · {row.line2}
                    </p>
                    <p className="text-muted-foreground">
                      {t("daily.low")}: {formatTemperature(row.temperatureMin, units)} · {t("daily.high")}: {formatTemperature(row.temperatureMax, units)}
                    </p>
                    {row.precipLabel && (
                      <p className="text-weather-rain mt-1 text-sm">
                        {t("daily.precip")}: {row.precipLabel}
                      </p>
                    )}
                    <div className="text-sky-400 mt-1 text-sm flex items-center justify-between">
                      <span>{t('weather.wind')}: {formatWindSpeed(row.windSpeedMax, units)} {windSpeedUnitLabel(units)}</span>
                      <div style={{ transform: `rotate(${row.windDirectionDominant}deg)` }} className="inline-block transition-transform duration-500 ml-2">
                        <div className="w-0 h-0 border-l-[3px] border-l-transparent border-r-[3px] border-r-transparent border-b-[6px] border-b-sky-400" />
                      </div>
                    </div>
                    {/* Gusts only when they reach strong-wind territory — the
                        sustained max already reads above. UV shows whenever the
                        day carries a peak, since "peak 9" is actionable even
                        when the current-hour reading is quiet. */}
                    {row.windGustMax != null && row.windGustMax >= STRONG_WIND_GUST_KMH && (
                      <p className="text-foreground mt-1 text-sm">
                        {t('weather.windGust')}: {formatWindSpeed(row.windGustMax, units)} {windSpeedUnitLabel(units)}
                      </p>
                    )}
                    {row.uvIndexMax != null && (
                      <p className="text-foreground mt-1 text-sm">
                        {t('weather.uvIndex')}: {Math.round(row.uvIndexMax)}
                      </p>
                    )}
                  </div>
                );
              }}
            />
            <Bar
              dataKey="temperatureRange"
              radius={[2, 2, 2, 2]}
              isAnimationActive={false}
            >
              <LabelList
                dataKey="temperatureMax"
                position="top"
                offset={8}
                style={{ fontSize: '15px', fill: 'hsl(var(--foreground))', fontWeight: 500 }}
                formatter={(val) => formatTemperature(Number(val), units)}
              />
              <LabelList
                dataKey="temperatureMin"
                position="bottom"
                offset={8}
                style={{ fontSize: '14px', fill: 'hsl(var(--muted-foreground))', fontWeight: 400 }}
                formatter={(val) => formatTemperature(Number(val), units)}
              />
              {chartData.map((row) => (
                <Cell key={`cell-${row.index}`} fill={`url(#dailyTempRange-${row.index})`} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* Screen-reader-only data table — accessible alternative to the chart.
          Mirrors the chartData rows. sr-only wraps a div, not the table
          itself: tables treat width/height as minimums (the 1px sr-only box
          grows to content size) and WebKit doesn't clip table boxes with
          clip-path, so the caption painted over the card's kicker on iOS. */}
      <div className="sr-only">
        <table>
          <caption>{t('daily.chartLabel')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('daily.date')}</th>
              <th scope="col">{t('daily.low')}</th>
              <th scope="col">{t('daily.high')}</th>
              <th scope="col">{t('daily.precip')}</th>
              <th scope="col">{t('weather.wind')}</th>
              {/* Columns only when the week carries the data — pre-gust cached
                  snapshots render the exact table that shipped before. */}
              {hasGustData && <th scope="col">{t('weather.windGust')}</th>}
              {hasUvData && <th scope="col">{t('weather.uvIndex')}</th>}
            </tr>
          </thead>
          <tbody>
            {chartData.map((row, i) => (
              <tr key={`sr-day-${i}`}>
                <th scope="row">{`${row.line1} ${row.line2}`}</th>
                <td>{formatTemperature(row.temperatureMin, units)}</td>
                <td>{formatTemperature(row.temperatureMax, units)}</td>
                <td>{row.precipLabel ?? '—'}</td>
                <td>{`${formatWindSpeed(row.windSpeedMax, units)} ${windSpeedUnitLabel(units)}`}</td>
                {hasGustData && (
                  <td>
                    {row.windGustMax != null ? `${formatWindSpeed(row.windGustMax, units)} ${windSpeedUnitLabel(units)}` : '—'}
                  </td>
                )}
                {hasUvData && (
                  <td>{row.uvIndexMax != null ? Math.round(row.uvIndexMax) : '—'}</td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
});

DailyForecast.displayName = 'DailyForecast';