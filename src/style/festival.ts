import type { Season, TimeOfDay, WeatherType } from './palette';

export type FestivalId = 'none' | 'lantern' | 'dragonboat' | 'midautumn';

export interface FestivalMeta {
  readonly id: FestivalId;
  readonly label: string;
  readonly shortTag: string;
}

export const FESTIVAL_META: Record<FestivalId, FestivalMeta> = {
  none: { id: 'none', label: '', shortTag: '' },
  lantern: { id: 'lantern', label: '元宵灯会', shortTag: '元宵' },
  dragonboat: { id: 'dragonboat', label: '端午竞渡', shortTag: '端午' },
  midautumn: { id: 'midautumn', label: '中秋望月', shortTag: '中秋' },
};

interface FestivalDateWindow {
  /** Inclusive Gregorian start as [month (1-12), day (1-31)] */
  readonly start: readonly [number, number];
  /** Inclusive Gregorian end as [month (1-12), day (1-31)] */
  readonly end: readonly [number, number];
}

interface YearFestivalSchedule {
  readonly lantern: FestivalDateWindow;
  readonly dragonboat: FestivalDateWindow;
  readonly midautumn: FestivalDateWindow;
}

/**
 * Deterministic Gregorian date windows (2025-2035) for traditional Jiangnan festivals:
 * - Lantern Festival (正月十五, ±1 day window)
 * - Dragon Boat Festival (五月初五, ±1 day window)
 * - Mid-Autumn Festival (八月十五, ±1 day window)
 */
export const FESTIVAL_CALENDAR_2025_2035: Readonly<Record<number, YearFestivalSchedule>> = {
  2025: {
    lantern: { start: [2, 11], end: [2, 13] },
    dragonboat: { start: [5, 30], end: [6, 1] },
    midautumn: { start: [10, 5], end: [10, 7] },
  },
  2026: {
    lantern: { start: [3, 2], end: [3, 4] },
    dragonboat: { start: [6, 18], end: [6, 20] },
    midautumn: { start: [9, 24], end: [9, 26] },
  },
  2027: {
    lantern: { start: [2, 19], end: [2, 21] },
    dragonboat: { start: [6, 8], end: [6, 10] },
    midautumn: { start: [9, 14], end: [9, 16] },
  },
  2028: {
    lantern: { start: [2, 8], end: [2, 10] },
    dragonboat: { start: [5, 27], end: [5, 29] },
    midautumn: { start: [10, 2], end: [10, 4] },
  },
  2029: {
    lantern: { start: [2, 26], end: [2, 28] },
    dragonboat: { start: [6, 15], end: [6, 17] },
    midautumn: { start: [9, 21], end: [9, 23] },
  },
  2030: {
    lantern: { start: [2, 16], end: [2, 18] },
    dragonboat: { start: [6, 4], end: [6, 6] },
    midautumn: { start: [9, 11], end: [9, 13] },
  },
  2031: {
    lantern: { start: [2, 5], end: [2, 7] },
    dragonboat: { start: [6, 23], end: [6, 25] },
    midautumn: { start: [9, 30], end: [10, 2] },
  },
  2032: {
    lantern: { start: [2, 24], end: [2, 26] },
    dragonboat: { start: [6, 11], end: [6, 13] },
    midautumn: { start: [9, 18], end: [9, 20] },
  },
  2033: {
    lantern: { start: [2, 13], end: [2, 15] },
    dragonboat: { start: [5, 31], end: [6, 2] },
    midautumn: { start: [9, 7], end: [9, 9] },
  },
  2034: {
    lantern: { start: [3, 4], end: [3, 6] },
    dragonboat: { start: [6, 19], end: [6, 21] },
    midautumn: { start: [9, 26], end: [9, 28] },
  },
  2035: {
    lantern: { start: [2, 21], end: [2, 23] },
    dragonboat: { start: [6, 9], end: [6, 11] },
    midautumn: { start: [9, 15], end: [9, 17] },
  },
};

function toMonthDayKey(month: number, day: number): number {
  return month * 100 + day;
}

function isWithinWindow(
  month: number,
  day: number,
  win: FestivalDateWindow,
): boolean {
  const key = toMonthDayKey(month, day);
  return (
    key >= toMonthDayKey(win.start[0], win.start[1]) &&
    key <= toMonthDayKey(win.end[0], win.end[1])
  );
}

/**
 * Parses ?festival=lantern|dragonboat|midautumn|none query param.
 * Returns null if absent or invalid.
 */
export function parseFestivalParam(raw: string | null): FestivalId | null {
  if (raw === null) {
    return null;
  }
  const normalized = raw.trim().toLowerCase();
  if (
    normalized === 'lantern' ||
    normalized === 'dragonboat' ||
    normalized === 'midautumn' ||
    normalized === 'none'
  ) {
    return normalized;
  }
  return null;
}

/**
 * True when any non-empty ?festival=... debug query parameter was supplied.
 * Used to block localStorage writes for both world and scenery saves.
 */
export function hasFestivalDebugParam(raw: string | null): boolean {
  return raw !== null && raw.trim().length > 0;
}

/**
 * Pure deterministic festival lookup by local calendar date (2025-2035).
 */
export function detectFestivalByDate(date: Date = new Date()): FestivalId {
  const year = date.getFullYear();
  const schedule = FESTIVAL_CALENDAR_2025_2035[year];
  if (!schedule) {
    return 'none';
  }
  const month = date.getMonth() + 1;
  const day = date.getDate();

  if (isWithinWindow(month, day, schedule.lantern)) {
    return 'lantern';
  }
  if (isWithinWindow(month, day, schedule.dragonboat)) {
    return 'dragonboat';
  }
  if (isWithinWindow(month, day, schedule.midautumn)) {
    return 'midautumn';
  }
  return 'none';
}

/**
 * Resolves the active festival: explicit ?festival=... (including 'none') takes precedence
 * over the calendar date; invalid/absent values fall back to detectFestivalByDate.
 */
export function resolveActiveFestival(
  rawParam: string | null,
  date: Date = new Date(),
): FestivalId {
  const explicit = parseFestivalParam(rawParam);
  if (explicit !== null) {
    return explicit;
  }
  return detectFestivalByDate(date);
}

const SEASON_CHAR: Record<Season, string> = {
  spring: '春',
  summer: '夏',
  autumn: '秋',
  winter: '冬',
};

/**
 * Formats a concise, poetic mood colophon tag for the 1600x1000 Xuan-paper postcard,
 * reflecting season, time of day, weather, and active festival.
 */
export function formatPostcardMoodTag(
  timeOfDay: TimeOfDay,
  weather: WeatherType,
  season: Season = 'spring',
  festival: FestivalId = 'none',
): string {
  const seasonLabel = SEASON_CHAR[season];
  if (festival !== 'none') {
    const festShort = FESTIVAL_META[festival].shortTag;
    const timeShort =
      timeOfDay === 'day' ? '昼' : timeOfDay === 'dusk' ? '暮' : '夜';
    const weatherShort =
      weather === 'rain' ? '雨' : season === 'winter' ? '雪' : '';
    return `${festShort} · ${seasonLabel}${timeShort}${weatherShort}`;
  }

  const timeLabel =
    timeOfDay === 'day' ? '白日' : timeOfDay === 'dusk' ? '暮色' : '夜色';
  const weatherLabel =
    weather === 'rain'
      ? '烟雨'
      : season === 'winter'
        ? '飞雪'
        : season === 'autumn'
          ? '落叶'
          : '晴和';
  return `${seasonLabel} · ${timeLabel}${weatherLabel}`;
}
