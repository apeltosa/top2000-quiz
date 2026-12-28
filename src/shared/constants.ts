export const DEFAULT_SONG_DURATION_SEC = 230;
export const MIN_SONG_DURATION_SEC = 90;
export const MAX_SONG_DURATION_SEC = 900;
export const DEFAULT_TALK_GAP_SEC = 15;
/** Hourly news, commercials, and opening DJ intro lead-in before the first song starts (:06:30 past). */
export const DEFAULT_HOUR_START_OFFSET_SEC = 390;
/** End-of-hour commercial/news buffer so regular hourly music ends by :56:00 (2970s active window). */
export const DEFAULT_HOUR_END_OFFSET_SEC = 240;
export const HOUR_SECONDS = 3600;
/** Dec 25–31, 2026 are in Central European Time (UTC+01:00, winter time). */
export const CET_OFFSET_SEC = 3600;

export const MAX_DISPLAY_NAME_LENGTH = 40;
export const MIN_RANK = 1;
export const MAX_RANK = 2000;
export const LESS_BORING_BANNER_START_RANK = 900;

export const ANSWER_GRACE_PERIOD_SEC = 15;
export const SPEED_BONUS_WINDOW_SEC = 15;
export const SPEED_BONUS_MULTIPLIER = 2;
export const DOUBLE_POINTS_DAY_MULTIPLIER = 2;
/** Dec 31, 2026 00:00:00 CET (UTC+01:00) in Unix epoch seconds. */
export const DOUBLE_POINTS_START_UTC = Date.UTC(2026, 11, 30, 23, 0, 0) / 1000;
/** Jan 1, 2027 00:00:00 CET (UTC+01:00) in Unix epoch seconds (exclusive). */
export const DOUBLE_POINTS_END_UTC = Date.UTC(2026, 11, 31, 23, 0, 0) / 1000;
export const LIVE_CACHE_TTL_SEC = 15;
export const LIVE_STICKY_MAX_AGE_SEC = 300;

export const MAX_ANSWER_LENGTH = 300;
export const MAX_PLAYER_ID_LENGTH = 64;
