import { memo } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useMinuteNow } from "@/hooks/useMinuteNow";
import { formatInTimezone, appLocale } from "@/lib/utils";

interface LocalClockProps {
  /** IANA timezone (e.g. "Asia/Hong_Kong"). When undefined, falls back to the browser locale. */
  timezone?: string;
}

/**
 * LocalClock — the HH:MM + date display.
 *
 * The timer itself lives in `useMinuteNow` so the sun-cycle strip follows
 * the exact same tick spec (minute-aligned first tick, visibilitychange
 * wake rebuild) from one implementation. Only this small subtree re-renders
 * per tick; the rest of the header stays referentially stable.
 *
 * A weather forecast is minute-accurate at best, so the clock shows HH:MM
 * (no seconds, on any viewport) and ticks once a minute — 60× fewer
 * re-renders than a seconds display.
 */
export const LocalClock = memo(({ timezone }: LocalClockProps) => {
  const { language } = useLanguage();
  const nowMs = useMinuteNow();
  const currentTime = new Date(nowMs);

  const locale = appLocale(language);
  const hour12 = language !== 'tc';

  const dateText = timezone
    ? formatInTimezone(currentTime, locale, {
        timeZone: timezone,
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        weekday: 'long',
      })
    : currentTime.toLocaleDateString();

  const timeText = timezone
    ? formatInTimezone(currentTime, locale, {
        timeZone: timezone,
        hour: '2-digit',
        minute: '2-digit',
        hour12,
      })
    : currentTime.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', hour12 });

  // Compact date for narrow viewports — the full weekday + date doesn't fit
  // in the header row when warnings + settings are pinned to the right on a
  // 360-411px phone.
  const shortDateText = timezone
    ? formatInTimezone(currentTime, locale, {
        timeZone: timezone,
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })
    : currentTime.toLocaleDateString();

  return (
    <div className="flex items-baseline gap-1.5 sm:gap-2 whitespace-nowrap">
      {/* Long-form date on sm+, compact "MMM D, YYYY" below so the
          warnings+settings row never pushes off-screen on narrow phones. */}
      <span className="hidden sm:inline text-sm uppercase tracking-[0.18em] text-muted-foreground tabular-nums">
        {dateText}
      </span>
      <span className="sm:hidden text-xs uppercase tracking-[0.14em] text-muted-foreground tabular-nums">
        {shortDateText}
      </span>
      <span aria-hidden className="text-xs sm:text-sm text-muted-foreground/60">|</span>
      <span className="text-xs sm:text-sm uppercase tracking-[0.14em] sm:tracking-[0.18em] text-foreground tabular-nums">
        {timeText}
      </span>
    </div>
  );
});
LocalClock.displayName = 'LocalClock';
