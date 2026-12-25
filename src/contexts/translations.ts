export type Language = 'en' | 'tc';

/**
 * Map our short language codes to BCP-47 `lang` values that screen readers
 * and browser TTS engines can recognise. 'tc' is Traditional Chinese as used
 * in Hong Kong; 'en' is generic English.
 */
export const HTML_LANG: Record<Language, string> = {
  en: 'en',
  tc: 'zh-Hant-HK',
};

export const VALID_LANGUAGES: ReadonlySet<Language> = new Set<Language>(['en', 'tc']);

export const translations: Record<Language, Record<string, string>> = {
  en: {
    // Header
    'hko.name': 'Hong Kong Observatory',
    
    // Weather alerts
    'alerts.title': 'Weather Alerts',
    'alerts.issued': 'Issued',
    'alerts.toast.issued': '{0} now in effect',
    'alerts.toast.cancelled': '{0} cancelled',
    'alerts.toast.view': 'View',

    // Warning names (used for both real HKO warnings and dev-simulated ones;
    // look up via t(`warnings.${code}`, w.name) so unknown codes fall back
    // to the API-provided name).
    'warnings.TC1': 'Standby Signal No. 1',
    'warnings.TC3': 'Strong Wind Signal No. 3',
    'warnings.TC8': 'No. 8 Gale or Storm Signal',
    'warnings.TC8NE': 'No. 8 Northeast Gale or Storm Signal',
    'warnings.TC8SE': 'No. 8 Southeast Gale or Storm Signal',
    'warnings.TC8SW': 'No. 8 Southwest Gale or Storm Signal',
    'warnings.TC8NW': 'No. 8 Northwest Gale or Storm Signal',
    'warnings.TC9': 'No. 9 Increasing Gale or Storm Signal',
    'warnings.TC10': 'No. 10 Hurricane Signal',
    'warnings.WRAIN': 'Amber Rainstorm Warning',
    'warnings.WRAINR': 'Red Rainstorm Warning',
    'warnings.WRAINB': 'Black Rainstorm Warning',
    'warnings.HKA': 'Very Hot Weather Warning',
    'warnings.COLD': 'Cold Weather Warning',
    'warnings.TS': 'Thunderstorm Warning',
    'warnings.FL': 'Frost Warning',
    'warnings.MW': 'Strong Monsoon Signal',
    'warnings.LM': 'Landslip Warning',
    'warnings.FOG': 'Fog Warning',
    'warnings.WFIRE': 'Fire Danger Warning',
    'warnings.WFNTSA': 'New Territories Northern Waters Flooding',

    // Umbrella section
    'umbrella.question': 'DO I NEED AN UMBRELLA TODAY?',
    'umbrella.yes': 'YES',
    'umbrella.no': 'NO',
    'umbrella.raining': "It's currently raining",
    'umbrella.chanceAt': '{0}% chance of rain at {1}',
    'umbrella.label': 'Umbrella',
    
    // Hourly forecast
    'hourly.title': 'HOURLY FORECAST',
    'hourly.now': 'Now',
    'hourly.temperature': 'Temperature',
    'hourly.rainChance': 'Rain Chance',
    'hourly.chartLabel': 'Hourly temperature and rain probability chart',
    'hourly.strongGusts': 'Strong gusts {0}',
    'hourly.joiner': ', ',
    'hourly.time': 'Time',

    // Daily forecast
    'daily.title': '7-DAY FORECAST',
    'daily.today': 'Today',
    'daily.tomorrow': 'Tomorrow',
    'daily.low': 'Low',
    'daily.high': 'High',
    'daily.precip': 'Precip.',
    'daily.date': 'Date',
    'precip.belowTrace': 'below {0}',
    'precip.unavailable': 'unavailable',
    'daily.chartLabel': '7-day temperature range and precipitation chart',
    'daily.sunrise': 'Sunrise',
    'daily.sunset': 'Sunset',

    // Temperature caption under the hero (now + today's L/H + short-term trend)
    'temp.now': 'Now',
    'temp.hi': 'H',
    'temp.lo': 'L',
    'trend.warmer': '{0}° warmer by {1}',
    'trend.cooler': '{0}° cooler by {1}',
    'trend.steady': 'no change',

    // Hero / editorial labels
    'header.dailyEdition': 'Daily Edition',

    // Weather condition descriptions (WMO codes)
    'weather.desc.clearSky': 'Clear sky',
    'weather.desc.mainlyClear': 'Mainly clear',
    'weather.desc.partlyCloudy': 'Partly cloudy',
    'weather.desc.cloudy': 'Cloudy',
    'weather.desc.overcast': 'Overcast',
    'weather.desc.foggy': 'Foggy',
    'weather.desc.depositingRimeFog': 'Depositing rime fog',
    'weather.desc.lightDrizzle': 'Light drizzle',
    'weather.desc.moderateDrizzle': 'Moderate drizzle',
    'weather.desc.denseDrizzle': 'Dense drizzle',
    'weather.desc.freezingDrizzle': 'Freezing drizzle',
    'weather.desc.denseFreezingDrizzle': 'Dense freezing drizzle',
    'weather.desc.lightRain': 'Light rain',
    'weather.desc.moderateRain': 'Moderate rain',
    'weather.desc.heavyRain': 'Heavy rain',
    'weather.desc.freezingRain': 'Freezing rain',
    'weather.desc.heavyFreezingRain': 'Heavy freezing rain',
    'weather.desc.slightSnow': 'Slight snow',
    'weather.desc.moderateSnow': 'Moderate snow',
    'weather.desc.heavySnow': 'Heavy snow',
    'weather.desc.snowGrains': 'Snow grains',
    'weather.desc.slightRainShowers': 'Slight rain showers',
    'weather.desc.moderateRainShowers': 'Moderate rain showers',
    'weather.desc.violentRainShowers': 'Violent rain showers',
    'weather.desc.slightSnowShowers': 'Slight snow showers',
    'weather.desc.heavySnowShowers': 'Heavy snow showers',
    'weather.desc.thunderstorm': 'Thunderstorm',
    'weather.desc.thunderstormWithHail': 'Thunderstorm with hail',
    'weather.desc.thunderstormWithHeavyHail': 'Thunderstorm with heavy hail',
    'weather.desc.unknown': 'Unknown',

    // HKO icon descriptions (50-65, 70-77, 80-93). Codes 60/61/62/64 and
    // 75/76/77 reuse weather.desc.* keys (wording matches WMO); see
    // Keep the mapping aligned with the HKO icon taxonomy.
    'hko.desc.sunny': 'Sunny',
    'hko.desc.sunnyPeriods': 'Sunny periods',
    'hko.desc.sunnyIntervals': 'Sunny intervals',
    'hko.desc.sunnyPeriodsFewShowers': 'Sunny periods with a few showers',
    'hko.desc.sunnyIntervalsShowers': 'Sunny intervals with showers',
    'hko.desc.rain': 'Rain',
    'hko.desc.thunderstorms': 'Thunderstorms',
    'hko.desc.clear': 'Clear',
    'hko.desc.clearPeriods': 'Clear periods',
    'hko.desc.clearIntervals': 'Clear intervals',
    'hko.desc.clearPeriodsFewShowers': 'Clear periods with a few showers',
    'hko.desc.clearIntervalsShowers': 'Clear intervals with showers',
    'hko.desc.windy': 'Windy',
    'hko.desc.dry': 'Dry',
    'hko.desc.humid': 'Humid',
    'hko.desc.fog': 'Fog',
    'hko.desc.mist': 'Mist',
    'hko.desc.haze': 'Haze',
    'hko.desc.hot': 'Hot',
    'hko.desc.warm': 'Warm',
    'hko.desc.cool': 'Cool',
    'hko.desc.cold': 'Cold',

    // Sunrise / sunset countdown
    'sun.now': 'now',
    'sun.inHoursMinutes': 'in {0}h {1}m',
    'sun.inHours': 'in {0}h',
    'sun.inMinutes': 'in {0}m',
    // Home-screen widget
    'widget.updated': 'Updated {0}',
    'widget.badge.WRAINA': 'Amber',
    'widget.badge.WRAINR': 'Red',
    'widget.badge.WRAINB': 'Black',
    'widget.badge.WTS': 'Storm',
    'widget.badge.WHOT': 'Hot',
    'widget.badge.WCOLD': 'Cold',
    'widget.badge.WFROST': 'Frost',
    'widget.badge.WMSGNL': 'Monsoon',
    'widget.badge.WL': 'Landslip',
    'widget.badge.WFIREY': 'Fire',
    'widget.badge.WFIRER': 'Fire',
    'widget.badge.WFNTSA': 'Flooding',
    'widget.badge.WTMW': 'Tsunami',
    // Sun-cycle progress strip (CurrentWeather)
    'sun.daylight': 'Daylight',
    'sun.night': 'Night',
    
    // City search
    'search.placeholder': 'Search for a city...',
    'search.searching': 'Searching...',
    'search.noResults': 'No cities found',
    'search.city': 'Search city',
    'search.useLocation': 'Use current location',
    'search.locationUpdated': 'Location updated to {0}',
    'search.locationError': 'Could not get your location. Please check permissions.',
    'search.recent': 'Recent',
    
    // Loading states
    'loading.fetchingData': 'Loading Weather Data...',
    'loading.findingLocation': 'Finding your location...',
    'loading.allowLocation': 'Please allow location access for local weather',
    'loading.welcome': 'Welcome to Weather',
    'loading.searchPrompt': 'Search for a city to see current weather and forecasts',
    'loading.failed': 'Failed to load weather data',
    'loading.tryAgain': 'Please try again later',
    
    // Fallback banners (thin strips)
    'fallback.hkoShort': 'Open-Meteo offline — showing Hong Kong Observatory data',

    // Data
    'data.refresh': 'Refresh Data',
    'data.refreshing': 'Refreshing weather data...',
    'data.refreshed': 'Weather data refreshed',
    'data.refreshFailed': 'Failed to refresh data',
    'data.partialShort': 'Partial data: only {0} available',
    'data.partialDataNoSource': 'Showing partial data only',
    'data.offline': 'Currently offline',
    'data.offlineShort': 'Offline — cached data from {0}',
    'data.refetchLive': 'Refetch live data',
    'data.checkStatus': 'check status',
    // WCAG 2.5.3 Label in Name — the visible label must be a contiguous
    // substring of the accessible name.
    'data.checkStatusAria': 'Check status — Open-Meteo status page',

    // Weather source
    'source.openMeteo': 'Open-Meteo',
    'source.openMeteoDesc': 'Global weather data',
    'source.hko': 'HK Observatory',
    'source.hkoDesc': 'Hong Kong only',
    'source.poweredByBoth': 'Data from {0} & {1}',
    'source.poweredBy': 'Data from {0}',
    
    // Language
    'language.en': 'English',
    'language.tc': '繁體中文',

    // Units (metric ↔ US)
    'settings.units': 'Units',
    'settings.metric': 'Metric',
    'settings.us': 'US',
    'unit.mph': 'mph',
    'unit.in': 'in',

    // Text size (root font-size scale)
    'settings.fontSize': 'Text size',
    'settings.fontSize.small': 'Small',
    'settings.fontSize.medium': 'Medium',
    'settings.fontSize.large': 'Large',

    // Theme (light/dark/auto) + language menu labels
    'settings.theme': 'Theme',
    'settings.theme.light': 'Light',
    'settings.theme.dark': 'Dark',
    'settings.theme.auto': 'Auto',
    'settings.language': 'Language',

    // Skip link
    'a11y.skipToMain': 'Skip to main content',

    // Current weather
    'weather.feelsLike': 'Feels like',
    'weather.wind': 'Wind',
    'weather.windGust': 'Gusts',
    'weather.windSpeed': 'Wind Speed',
    'weather.windDirection': 'Wind Direction',
    'weather.humidity': 'Humidity',
    'weather.uvIndex': 'UV Index',
    // UV exposure band labels (WHO UV index scale).
    'uv.low': 'Low',
    'uv.moderate': 'Moderate',
    'uv.high': 'High',
    'uv.veryHigh': 'Very High',
    'uv.extreme': 'Extreme',
    'uv.unavailable': 'unavailable',
    // Air Quality Health Index (EPD feed, HK locations only). Band names are
    // EPD's official five categories — NOT the four-band table in the issue
    // body (Very High is 8-10, Serious is 10+).
    'weather.aqhi': 'Air Quality (AQHI)',
    'aqhi.low': 'Low',
    'aqhi.moderate': 'Moderate',
    'aqhi.high': 'High',
    'aqhi.veryHigh': 'Very High',
    'aqhi.serious': 'Serious',
    'unit.kmh': 'km/h',
    // Quiet shelf — aria-label on the icon row holding distilled metrics.
    'quiet.shelfLabel': 'Metrics needing no attention',
    
    // Nowcast Map
    'nowcast.title': 'Rain Cloud Nowcast',
    'nowcast.subtitle': 'Is the rain coming in the next hour? Shall I stay or shall I leave?',
    'nowcast.downloading': 'Downloading nowcast data...',
    'nowcast.error': 'Could not load gridded rainfall data.',
    'nowcast.legend': 'Rainfall (mm)',
    'nowcast.legendShow': 'Show legend: {0}',
    'nowcast.legendHide': 'Hide legend: {0}',
    'nowcast.updated': 'Updated: {0}',
    'nowcast.mapLabel': 'Gridded rainfall nowcast map',
    'nowcast.play': 'Play timeline',
    'nowcast.pause': 'Pause timeline',
    'nowcast.slider': 'Rainfall timeline',
    'nowcast.stayOrGo': 'STAY OR GO',
    'nowcast.switchBasemap': 'Switch basemap (current: {0})',
    'nowcast.refreshNowcast': 'Refresh gridded nowcast',
    'nowcast.loadFailed': 'Failed to load data',
    'nowcast.tryAgain': 'Try Again',
    'nowcast.basemapLight': 'light',
    'nowcast.basemapDark': 'dark',
    // Background refetch failed but the previous grid is still on screen.
    // Shown as a small pill so the map underneath stays interactive.
    'nowcast.staleTitle': 'Using last known nowcast',
    'nowcast.staleDesc': 'Refresh failed. Showing the previous forecast — try again when connection is stable.',
    'nowcast.loadingSlow': 'Slow connection — fetching nowcast data',
    // Valid payload with nothing drawn: fully dry, or every cell under the
    // 0.2 mm trace floor. Distinguishes "no rain" from a fetch failure.
    'nowcast.noRainDetected': 'No rain detected right now',
    'nowcast.traceOnly': 'Only trace rain (< 0.2 mm) — too light to show',
    // Tap-to-inspect readout chip: rate + verdict for the tapped cell.
    // Verdict phrasing reuses rainstart.*; these carry what it lacks.
    'nowcast.inspectRate': '{0} mm/h',
    'nowcast.inspectNoRain': 'No rain in the {0}',
    'nowcast.inspectRainExpectedSr': 'rain expected',
    'nowcast.inspectClose': 'Close rainfall readout',

    // MSC (Vancouver) nowcast — GeoMet WMS. Step controls / loading / error
    // states reuse nowcast.*; these keys are MSC-specific (D-006).
    'msc.legendTitle': 'Precipitation intensity',
    'msc.intensityLow': 'Low',
    'msc.intensityModerate': 'Moderate',
    'msc.intensityHigh': 'High',
    'msc.noPrecipitation': 'No precipitation in forecast',
    'msc.usingLastAnalysis': 'Using last analysis at {0}',

    // Wind direction (aria-label on the rotating arrow SVG)
    'weather.windDirAria': 'Wind direction toward {0}° {1}',

    // Settings menu
    'settings.label': 'Settings',

    // Feedback dialog (FeedbackDialog / feedback.ts, HML-44) — in-app
    // submission via the /api/feedback function into the Linear SUPPORT
    // team. Diagnostics keys in feedback-diagnostics.ts stay English by
    // design (developer-facing).
    'settings.feedback': 'Feedback',
    'feedback.title': 'Send feedback',
    'feedback.description': 'Your message goes straight to the developer — device details are attached automatically.',
    'feedback.type': 'What is it about?',
    'feedback.type.bug': 'Bug report',
    'feedback.type.feature': 'Feature request',
    'feedback.type.question': 'Question',
    'feedback.message': 'Your message',
    'feedback.placeholder': 'Describe what happened, or what you wish the app did…',
    'feedback.send': 'Send',
    'feedback.sent': 'Feedback sent — thank you!',
    'feedback.sendFailed': 'Sending failed — try again, or use Copy details',
    'feedback.offlineHint': 'You are offline — reconnect to send, or copy the details for later.',
    'feedback.copy': 'Copy details',
    'feedback.copied': 'Details copied',
    'feedback.copyFailed': 'Could not copy the details',

    // Hourly / daily chart kickers
    'hourly.nextNHours': 'The next {0} hours',
    'hourly.unavailable': 'Hourly forecast unavailable',
    // Source-neutral: the empty-forecast guard fires on any payload without
    // hourly rows, not only on the OM-failure path.
    'hourly.unavailableDesc': 'Hourly data is temporarily unavailable from your weather sources.',
    'daily.lookAhead': 'A look ahead',

    // 404 page
    'notFound.code': '404',
    'notFound.title': 'Oops! Page not found',
    'notFound.returnHome': 'Return to Home',

    // PWA install button (visible label)
    'pwa.install': 'Install',

    // Share forecast (ShareForecastButton / share-forecast.ts) — compose the
    // upcoming days (or hours) into a message the user can send to friends.
    'share.forecast': 'Share forecast',
    'share.forecastHourly': 'Share hourly forecast',
    'share.title': 'Weather outlook',
    'share.header': 'Weather in {0} for the coming days:',
    'share.hourlyHeader': 'Weather in {0} for the coming hours (as of {1}):',
    'share.rainChance': '{0}% rain',
    'share.copied': 'Forecast copied — paste it to your friends',
    'share.copyFailed': 'Could not copy the forecast',

    // Rain-start banner (HKO nowcast 0–2 h + Open-Meteo beyond; see
    // RainStartBanner / rain-start.ts). It renders only for rain-expected /
    // raining-now verdicts. Open-Meteo segments are city-scale
    // (~8 km cells), so they carry the city-scale qualifier — wording must
    // stay location-neutral (the banner renders for every city, not just
    // Hong Kong). rainstart.horizon labels the sparkline span and must
    // match the banner's VERDICT_HORIZON_MIN.
    'rainstart.now': 'Raining now',
    'rainstart.nowUntil': 'Raining now · easing around {0}',
    'rainstart.expectedIn': 'Rain expected around {0} · {1}',
    // Screen-reader twin of expectedIn without the per-minute countdown —
    // live-region content must stay stable across minute ticks.
    'rainstart.expectedAt': 'Rain expected around {0}',
    'rainstart.citywide': 'city-scale forecast',
    'rainstart.horizon': 'next {0} h',
    'rainstart.inMinutes': 'in ~{0} min',
    'rainstart.inHours': 'in ~{0} h',
    'rainstart.inHoursMin': 'in ~{0} h {1} min',

    // At-a-glance rain chip — jumps to the nowcast pane (see AtAGlance).
    'glance.rainAria': 'Rain chance {0}%. View the rainfall nowcast map.',
    'glance.rainTitle': 'View rainfall nowcast',

    // Holiday countdown badge in the header (see HolidayBadge) — "Tomorrow"
    // has its own phrasing so {0} in holidayIn is always ≥ 2.
    'glance.holidayIn': '{0} days to {1}',
    'glance.holidayTomorrow': 'Tomorrow: {0}',
    'glance.holidayToday': 'Today: {0}',
    'glance.holidayDetails': 'View holiday details',
    // Full badge label: the localized countdown sentence + the affordance.
    'glance.holidayBadgeAria': '{0}. View holiday details.',
    'glance.holidayRegion': 'Hong Kong public holiday',
    // Easter egg toast fired once on the holiday itself (see Index).
    'glance.holidayEggToast': '{0} — enjoy the day off!',
  },
  tc: {
    // Header
    'hko.name': '香港天文台',
    
    // Weather alerts
    'alerts.title': '天氣警告',
    'alerts.issued': '發出時間',
    'alerts.toast.issued': '{0} 現正生效',
    'alerts.toast.cancelled': '{0} 已經取消',
    'alerts.toast.view': '查看',

    // Warning names (used for both real HKO warnings and dev-simulated ones;
    // look up via t(`warnings.${code}`, w.name) so unknown codes fall back
    // to the API-provided name).
    'warnings.TC1': '一號戒備信號',
    'warnings.TC3': '三號強風信號',
    'warnings.TC8': '八號烈風或暴風信號',
    'warnings.TC8NE': '八號東北烈風或暴風信號',
    'warnings.TC8SE': '八號東南烈風或暴風信號',
    'warnings.TC8SW': '八號西南烈風或暴風信號',
    'warnings.TC8NW': '八號西北烈風或暴風信號',
    'warnings.TC9': '九號烈風或暴風增強信號',
    'warnings.TC10': '十號颶風信號',
    'warnings.WRAIN': '黃色暴雨警告信號',
    'warnings.WRAINR': '紅色暴雨警告信號',
    'warnings.WRAINB': '黑色暴雨警告信號',
    'warnings.HKA': '酷熱天氣警告',
    'warnings.COLD': '寒冷天氣警告',
    'warnings.TS': '雷暴警告',
    'warnings.FL': '霜凍警告',
    'warnings.MW': '強烈季候風信號',
    'warnings.LM': '山泥傾瀉警告',
    'warnings.FOG': '霧警告',
    'warnings.WFIRE': '火災危險警告',
    'warnings.WFNTSA': '新界北部水浸特別報告',

    // Umbrella section
    'umbrella.question': '今日需要帶雨傘嗎？',
    'umbrella.yes': '需要',
    'umbrella.no': '不需要',
    'umbrella.raining': '現正下雨',
    'umbrella.chanceAt': '{1}有{0}%機會下雨',
    'umbrella.label': '雨傘',
    
    // Hourly forecast
    'hourly.title': '每小時預報',
    'hourly.now': '現在',
    'hourly.temperature': '溫度',
    'hourly.rainChance': '降雨機率',
    'hourly.chartLabel': '每小時溫度與降雨機率圖表',
    'hourly.strongGusts': '強陣風 {0}',
    'hourly.joiner': '，',
    'hourly.time': '時間',

    // Daily forecast
    'daily.title': '7日天氣預報',
    'daily.today': '今日',
    'daily.tomorrow': '明日',
    'daily.low': '最低',
    'daily.high': '最高',
    'daily.precip': '降雨量',
    'daily.date': '日期',
    'precip.belowTrace': '低於 {0}',
    'precip.unavailable': '無法取得',
    'daily.sunrise': '日出',
    'daily.sunset': '日落',
    'daily.chartLabel': '七日溫度範圍與降雨量圖表',

    // Temperature caption under the hero (now + today's L/H + short-term trend)
    'temp.now': '現在',
    'temp.hi': '高',
    'temp.lo': '低',
    'trend.warmer': '至 {1} 升 {0}°',
    'trend.cooler': '至 {1} 降 {0}°',
    'trend.steady': '無變化',

    // Hero / editorial labels
    'header.dailyEdition': '每日天氣',

    // Weather condition descriptions (WMO codes)
    'weather.desc.clearSky': '晴朗',
    'weather.desc.mainlyClear': '大致晴朗',
    'weather.desc.partlyCloudy': '局部多雲',
    'weather.desc.cloudy': '多雲',
    'weather.desc.overcast': '多雲',
    'weather.desc.foggy': '有霧',
    'weather.desc.depositingRimeFog': '霧淞',
    'weather.desc.lightDrizzle': '毛毛雨',
    'weather.desc.moderateDrizzle': '小雨',
    'weather.desc.denseDrizzle': '濃毛毛雨',
    'weather.desc.freezingDrizzle': '凍毛毛雨',
    'weather.desc.denseFreezingDrizzle': '濃凍毛毛雨',
    'weather.desc.lightRain': '微雨',
    'weather.desc.moderateRain': '中雨',
    'weather.desc.heavyRain': '大雨',
    'weather.desc.freezingRain': '凍雨',
    'weather.desc.heavyFreezingRain': '大雨兼凍雨',
    'weather.desc.slightSnow': '小雪',
    'weather.desc.moderateSnow': '中雪',
    'weather.desc.heavySnow': '大雪',
    'weather.desc.snowGrains': '雪粒',
    'weather.desc.slightRainShowers': '小陣雨',
    'weather.desc.moderateRainShowers': '中陣雨',
    'weather.desc.violentRainShowers': '猛烈陣雨',
    'weather.desc.slightSnowShowers': '小陣雪',
    'weather.desc.heavySnowShowers': '大陣雪',
    'weather.desc.thunderstorm': '雷暴',
    'weather.desc.thunderstormWithHail': '雷暴夾冰雹',
    'weather.desc.thunderstormWithHeavyHail': '強雷暴夾冰雹',
    'weather.desc.unknown': '未知',

    // HKO icon descriptions (50-65, 70-77, 80-93). Codes that share
    // wording with WMO use the weather.desc.* keys; see
    // TC phrasing follows HK conventions
    // (天晴 / 多雲 / 密雲 / 轉雨 etc.) so the headline reads naturally to HK
    // users. Day/night parallels mirror each other (50 ↔ 70, 51 ↔ 71, etc.)
    // so the nighttime wording reuses the daytime vocabulary.
    'hko.desc.sunny': '天晴',
    'hko.desc.sunnyPeriods': '短暫陽光',
    'hko.desc.sunnyIntervals': '部分時間有陽光',
    'hko.desc.sunnyPeriodsFewShowers': '短暫陽光，局部有驟雨',
    'hko.desc.sunnyIntervalsShowers': '陽光驟雨',
    'hko.desc.rain': '雨',
    'hko.desc.thunderstorms': '雷暴',
    'hko.desc.clear': '天晴',
    'hko.desc.clearPeriods': '短暫天晴',
    'hko.desc.clearIntervals': '部分時間天晴',
    'hko.desc.clearPeriodsFewShowers': '短暫天晴，局部有驟雨',
    'hko.desc.clearIntervalsShowers': '部分時間有驟雨',
    'hko.desc.windy': '風勢頗大',
    'hko.desc.dry': '乾燥',
    'hko.desc.humid': '潮濕',
    'hko.desc.fog': '有霧',
    'hko.desc.mist': '薄霧',
    'hko.desc.haze': '煙霞',
    'hko.desc.hot': '炎熱',
    'hko.desc.warm': '和暖',
    'hko.desc.cool': '稍涼',
    'hko.desc.cold': '寒冷',

    // Sunrise / sunset countdown
    'sun.now': '現在',
    'sun.inHoursMinutes': '{0}小時{1}分後',
    'sun.inHours': '{0}小時後',
    'sun.inMinutes': '{0}分後',
    // Home-screen widget
    'widget.updated': '更新於 {0}',
    'widget.badge.WRAINA': '黃雨',
    'widget.badge.WRAINR': '紅雨',
    'widget.badge.WRAINB': '黑雨',
    'widget.badge.WTS': '雷暴',
    'widget.badge.WHOT': '酷熱',
    'widget.badge.WCOLD': '寒冷',
    'widget.badge.WFROST': '霜凍',
    'widget.badge.WMSGNL': '季風',
    'widget.badge.WL': '山泥傾瀉',
    'widget.badge.WFIREY': '火警',
    'widget.badge.WFIRER': '火警',
    'widget.badge.WFNTSA': '水浸',
    'widget.badge.WTMW': '海嘯',
    // Sun-cycle progress strip (CurrentWeather)
    'sun.daylight': '白天',
    'sun.night': '夜晚',
    
    // City search
    'search.placeholder': '搜尋城市...',
    'search.searching': '搜尋中...',
    'search.noResults': '找不到城市',
    'search.city': '搜尋城市',
    'search.useLocation': '使用目前位置',
    'search.locationUpdated': '位置已更新至 {0}',
    'search.locationError': '無法取得位置，請檢查權限設定。',
    'search.recent': '最近',
    
    // Loading states
    'loading.fetchingData': '正在載入天氣數據...',
    'loading.findingLocation': '正在取得位置...',
    'loading.allowLocation': '請允許存取位置以獲取當地天氣',
    'loading.welcome': '歡迎使用天氣',
    'loading.searchPrompt': '搜尋城市以查看天氣和預報',
    'loading.failed': '載入天氣資料失敗',
    'loading.tryAgain': '請稍後再試',
    
    // Fallback banners
    'fallback.hkoShort': 'Open-Meteo 離線中 — 已改為顯示香港天文台的數據',

    // Data
    'data.refresh': '刷新資料',
    'data.refreshing': '正在刷新天氣資料...',
    'data.refreshed': '天氣資料已刷新',
    'data.refreshFailed': '刷新資料失敗',
    'data.partialShort': '部分資料：目前僅有 {0}',
    'data.partialDataNoSource': '目前僅顯示部分資料',
    'data.offline': '目前離線',
    'data.offlineShort': '離線中 — 正在顯示 {0} 的快取資料',
    'data.refetchLive': '重新擷取即時資料',
    'data.checkStatus': '查看狀態',
    'data.checkStatusAria': '查看狀態 — Open-Meteo 狀態頁',

    // Weather source
    'source.openMeteo': 'Open-Meteo',
    'source.openMeteoDesc': '全球天氣資料',
    'source.hko': '香港天文台',
    'source.hkoDesc': '僅限香港',
    'source.poweredBy': '資料來源：{0}',
    'source.poweredByBoth': '資料來源：{0} 及 {1}',
    
    // Language
    'language.en': 'English',
    'language.tc': '繁體中文',

    // Units (metric ↔ US)
    'settings.units': '單位',
    'settings.metric': '公制',
    'settings.us': '美制',
    'unit.mph': '英里/小時',
    'unit.in': '英寸',

    // Text size (root font-size scale)
    'settings.fontSize': '字體大小',
    'settings.fontSize.small': '細',
    'settings.fontSize.medium': '標準',
    'settings.fontSize.large': '大',

    // Theme (light/dark/auto) + language menu labels
    'settings.theme': '主題',
    'settings.theme.light': '淺色',
    'settings.theme.dark': '深色',
    'settings.theme.auto': '自動',
    'settings.language': '語言',

    // Skip link
    'a11y.skipToMain': '跳到主要內容',

    // Current weather
    'weather.feelsLike': '體感溫度',
    'weather.wind': '風',
    'weather.windGust': '陣風',
    'weather.windSpeed': '風速',
    'weather.windDirection': '風向',
    'weather.humidity': '濕度',
    'weather.uvIndex': '紫外線指數',
    // UV 強度級別（WHO UV 指數分級）。
    'uv.low': '低',
    'uv.moderate': '中',
    'uv.high': '高',
    'uv.veryHigh': '甚高',
    'uv.extreme': '極高',
    'uv.unavailable': '無法取得',
    // 空氣質素健康指數（環境保護署，僅香港地區）。級別名稱按環保署官方
    // 五級制：低（1-3）、中（4-6）、高（7）、甚高（8-10）、嚴重（10+）。
    'weather.aqhi': '空氣質素健康指數',
    'aqhi.low': '低',
    'aqhi.moderate': '中',
    'aqhi.high': '高',
    'aqhi.veryHigh': '甚高',
    'aqhi.serious': '嚴重',
    'unit.kmh': '公里/小時',
    // Quiet shelf — aria-label on the icon row holding distilled metrics.
    'quiet.shelfLabel': '無需關注的指標',
    
    // Nowcast Map
    'nowcast.title': '雨雲即時預報',
    'nowcast.subtitle': '未來一小時會下雨嗎？我該留下還是離開？',
    'nowcast.downloading': '正在下載雨量預報數據...',
    'nowcast.error': '無法載入雨量預報數據。',
    'nowcast.legend': '降雨量 (毫米)',
    'nowcast.legendShow': '顯示圖例：{0}',
    'nowcast.legendHide': '隱藏圖例：{0}',
    'nowcast.updated': '更新時間: {0}',
    'nowcast.mapLabel': '網格雨量預報地圖',
    'nowcast.play': '播放時間線',
    'nowcast.pause': '暫停時間線',
    'nowcast.slider': '雨量時間線',
    'nowcast.stayOrGo': '留或走',
    'nowcast.switchBasemap': '切換地圖底圖（目前：{0}）',
    'nowcast.refreshNowcast': '刷新雨量預報',
    'nowcast.loadFailed': '載入資料失敗',
    'nowcast.tryAgain': '重試',
    'nowcast.basemapLight': '淺色',
    'nowcast.basemapDark': '深色',
    'nowcast.staleTitle': '正在使用上次預報',
    'nowcast.staleDesc': '刷新失敗，正在顯示先前的雨量預報 — 網絡穩定後請重試。',
    'nowcast.loadingSlow': '網絡較慢 — 正在下載雨量預報',
    // 有效數據但地圖上沒有繪製任何雨量：全境乾燥，或所有格子低於 0.2 毫米追跡下限。
    // 用於區分「沒有雨水」與「載入失敗」。
    'nowcast.noRainDetected': '現時沒有偵測到雨水',
    'nowcast.traceOnly': '只有微量雨水（低於 0.2 毫米），太輕未能顯示',
    // Tap-to-inspect readout chip: rate + verdict for the tapped cell.
    // Verdict phrasing reuses rainstart.*; these carry what it lacks.
    'nowcast.inspectRate': '{0} 毫米/小時',
    'nowcast.inspectNoRain': '{0}內預計無雨',
    'nowcast.inspectRainExpectedSr': '預計有雨',
    'nowcast.inspectClose': '關閉雨量讀數',

    // MSC（溫哥華）預報 — GeoMet WMS。步驟控制／載入／錯誤狀態沿用 nowcast.*，以下為 MSC 專用鍵（D-006）。
    'msc.legendTitle': '降水強度',
    'msc.intensityLow': '低',
    'msc.intensityModerate': '中等',
    'msc.intensityHigh': '高',
    'msc.noPrecipitation': '預報中沒有降水',
    'msc.usingLastAnalysis': '正在使用最近一次分析（{0}）',

    // Wind direction (aria-label on the rotating arrow SVG)
    'weather.windDirAria': '風向：{0}° {1}',

    // Settings menu
    'settings.label': '設定',

    // 意見回饋（FeedbackDialog / feedback.ts，HML-44）— 透過 /api/feedback
    // 直接在應用程式內提交至 Linear SUPPORT 團隊。
    // feedback-diagnostics.ts 的診斷鍵值維持英文（開發者閱讀）。
    'settings.feedback': '意見回饋',
    'feedback.title': '傳送意見回饋',
    'feedback.description': '訊息會直接交給開發者，並自動附上裝置資料。',
    'feedback.type': '關於哪一類？',
    'feedback.type.bug': '回報問題',
    'feedback.type.feature': '功能建議',
    'feedback.type.question': '查詢',
    'feedback.message': '你的訊息',
    'feedback.placeholder': '描述遇到的問題，或想要的功能…',
    'feedback.send': '傳送',
    'feedback.sent': '已傳送意見，多謝！',
    'feedback.sendFailed': '傳送失敗 — 請重試，或改用「複製詳情」。',
    'feedback.offlineHint': '目前離線 — 重新連線後即可傳送，或先複製詳情。',
    'feedback.copy': '複製詳情',
    'feedback.copied': '已複製詳情',
    'feedback.copyFailed': '無法複製詳情',

    // Hourly / daily chart kickers
    'hourly.nextNHours': '未來 {0} 小時',
    'hourly.unavailable': '暫無每小時預報',
    'hourly.unavailableDesc': '目前無法從天氣資料來源取得每小時預報資料。',
    'daily.lookAhead': '七日概覽',

    // 404 page
    'notFound.code': '404',
    'notFound.title': '抱歉，找不到此頁面',
    'notFound.returnHome': '返回首頁',

    // PWA install button (visible label)
    'pwa.install': '安裝',

    // Share forecast（ShareForecastButton / share-forecast.ts）— 把未來數日
    // （或數小時）天氣組成訊息，方便傳給朋友。
    'share.forecast': '分享天氣預報',
    'share.forecastHourly': '分享每小時天氣',
    'share.title': '天氣概況',
    'share.header': '{0}未來幾日天氣：',
    'share.hourlyHeader': '{0}未來幾小時天氣（截至 {1}）：',
    'share.rainChance': '降雨 {0}%',
    'share.copied': '已複製天氣預報，貼給朋友吧',
    'share.copyFailed': '無法複製天氣預報',

    // Rain-start banner（HKO 即時預報 0–2 小時 + 其後 Open-Meteo；見
    // RainStartBanner / rain-start.ts）。橫額只在「預計有雨／正在下雨」時
    // 顯示。Open-Meteo 網格約 8 公里，只屬
    // 城市尺度，故加上「城市尺度預報」標示；字眼不可預設香港（橫額在
    // 任何城市都會顯示）。rainstart.horizon 標示走勢圖的時間跨度，
    // 必須與橫額的 VERDICT_HORIZON_MIN 一致。
    'rainstart.now': '正在下雨',
    'rainstart.nowUntil': '正在下雨 · 預計 {0} 前後減弱',
    'rainstart.expectedIn': '預計 {0} 前後有雨 · {1}',
    // expectedIn 的讀屏版本：省去每分鐘變動的倒數，保持 live region 內容穩定。
    'rainstart.expectedAt': '預計 {0} 前後有雨',
    'rainstart.citywide': '城市尺度預報',
    'rainstart.horizon': '未來 {0} 小時',
    'rainstart.inMinutes': '約 {0} 分鐘後',
    'rainstart.inHours': '約 {0} 小時後',
    'rainstart.inHoursMin': '約 {0} 小時 {1} 分後',

    // At-a-glance 降雨標籤 — 跳至降雨即時預報面板（見 AtAGlance）。
    'glance.rainAria': '降雨機率 {0}%。查看降雨即時預報地圖。',
    'glance.rainTitle': '查看降雨即時預報',

    // 假期倒數徽章（見 HolidayBadge）—「明日」獨立措辭，holidayIn 的 {0} 只會是 ≥ 2。
    'glance.holidayIn': '仲有{0}天到{1}',
    'glance.holidayTomorrow': '明日：{0}',
    'glance.holidayToday': '今日：{0}',
    'glance.holidayDetails': '查看假期詳情',
    // 徽章完整標籤：倒數句子 + 互動說明。
    'glance.holidayBadgeAria': '{0}，查看假期詳情。',
    'glance.holidayRegion': '香港公眾假期',
    // 假日彩蛋提示：當日只會彈一次（見 Index）。
    'glance.holidayEggToast': '{0}快樂！好好享受假期。',
  },
};
