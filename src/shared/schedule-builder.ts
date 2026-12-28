import {
  CET_OFFSET_SEC,
  DEFAULT_HOUR_END_OFFSET_SEC,
  DEFAULT_HOUR_START_OFFSET_SEC,
  DEFAULT_SONG_DURATION_SEC,
  DEFAULT_TALK_GAP_SEC,
  HOUR_SECONDS,
  MAX_SONG_DURATION_SEC,
  MIN_RANK,
  MIN_SONG_DURATION_SEC,
} from "./constants.ts";
import type { Difficulty, Points, RawCsvSong, ScheduledSong } from "./types.ts";

export {
  DEFAULT_HOUR_END_OFFSET_SEC,
  DEFAULT_HOUR_START_OFFSET_SEC,
  DEFAULT_SONG_DURATION_SEC,
  DEFAULT_TALK_GAP_SEC,
  HOUR_SECONDS,
  MAX_SONG_DURATION_SEC,
  MIN_SONG_DURATION_SEC,
};

const EXPECTED_HEADERS = [
  "Rank",
  "Artist",
  "Title",
  "Year",
  "Date (CET)",
  "Time Slot (CET)",
  "Date (EET)",
  "Time Slot (EET)",
  "Difficulty",
  "Trivia Question",
  "Answer",
] as const;

const NL_TRANSLATION_HEADERS = [
  "Trivia Question (NL)",
  "Answer (NL)",
] as const;

export function difficultyToPoints(difficulty: Difficulty): Points {
  switch (difficulty) {
    case "Easy":
      return 1;
    case "Medium":
      return 2;
    case "Hard":
      return 3;
  }
}

export function isDifficulty(value: string): value is Difficulty {
  return value === "Easy" || value === "Medium" || value === "Hard";
}

/**
 * RFC 4180 CSV parser supporting CRLF/LF, quoted fields, escaped quotes (""),
 * and full UTF-8 content without requiring a trailing newline.
 */
export function parseCsv(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  const text = csvText.startsWith("\uFEFF") ? csvText.slice(1) : csvText;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];

    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"' && field.length === 0) {
      inQuotes = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\r") {
      if (text[i + 1] === "\n") {
        i++;
      }
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (char === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += char;
    }
  }

  if (inQuotes) {
    throw new Error("Malformed CSV: unterminated quoted field");
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows;
}

export function parseScheduleCsv(csvText: string): RawCsvSong[] {
  const rows = parseCsv(csvText).filter(
    (row) => !(row.length === 1 && row[0] === ""),
  );

  if (rows.length < 2) {
    throw new Error("Schedule CSV must contain a header row and data rows");
  }

  const header = rows[0]!;
  const hasNlColumns = header.length === EXPECTED_HEADERS.length + NL_TRANSLATION_HEADERS.length;
  if (header.length !== EXPECTED_HEADERS.length && !hasNlColumns) {
    throw new Error(
      `Unexpected CSV header column count: expected ${EXPECTED_HEADERS.length} or ${EXPECTED_HEADERS.length + NL_TRANSLATION_HEADERS.length}, got ${header.length}`,
    );
  }
  for (let i = 0; i < EXPECTED_HEADERS.length; i++) {
    if (header[i] !== EXPECTED_HEADERS[i]) {
      throw new Error(
        `Unexpected CSV header at column ${i}: expected "${EXPECTED_HEADERS[i]}", got "${header[i] ?? ""}"`,
      );
    }
  }
  if (hasNlColumns) {
    for (let i = 0; i < NL_TRANSLATION_HEADERS.length; i++) {
      const colIndex = EXPECTED_HEADERS.length + i;
      if (header[colIndex] !== NL_TRANSLATION_HEADERS[i]) {
        throw new Error(
          `Unexpected CSV header at column ${colIndex}: expected "${NL_TRANSLATION_HEADERS[i]}", got "${header[colIndex] ?? ""}"`,
        );
      }
    }
  }

  const expectedColumnCount = hasNlColumns
    ? EXPECTED_HEADERS.length + NL_TRANSLATION_HEADERS.length
    : EXPECTED_HEADERS.length;

  const songs: RawCsvSong[] = [];
  for (let rowIndex = 1; rowIndex < rows.length; rowIndex++) {
    const row = rows[rowIndex]!;
    if (row.length !== expectedColumnCount) {
      throw new Error(
        `Row ${rowIndex + 1} has ${row.length} columns; expected ${expectedColumnCount}`,
      );
    }

    const [
      rankStr,
      artist,
      title,
      yearStr,
      dateCet,
      timeSlotCet,
      dateEet,
      timeSlotEet,
      difficultyStr,
      question,
      answer,
      questionNlRaw,
      answerNlRaw,
    ] = row as [
      string,
      string,
      string,
      string,
      string,
      string,
      string,
      string,
      string,
      string,
      string,
      string?,
      string?,
    ];

    const rank = Number.parseInt(rankStr, 10);
    if (!Number.isInteger(rank) || rank < 1 || String(rank) !== rankStr) {
      throw new Error(`Invalid rank on row ${rowIndex + 1}: "${rankStr}"`);
    }

    const year = Number.parseInt(yearStr, 10);
    if (!Number.isInteger(year) || year < 1900 || year > 2100) {
      throw new Error(`Invalid year on row ${rowIndex + 1}: "${yearStr}"`);
    }

    if (!isDifficulty(difficultyStr)) {
      throw new Error(
        `Invalid difficulty on row ${rowIndex + 1}: "${difficultyStr}"`,
      );
    }

    const song: RawCsvSong = {
      rank,
      artist,
      title,
      year,
      dateCet,
      timeSlotCet,
      dateEet,
      timeSlotEet,
      difficulty: difficultyStr,
      question,
      answer,
    };

    if (hasNlColumns) {
      const questionNl = (questionNlRaw ?? "").trim();
      const answerNl = (answerNlRaw ?? "").trim();
      if (questionNl.length === 0) {
        throw new Error(`Missing Dutch question on row ${rowIndex + 1}`);
      }
      if (answerNl.length === 0) {
        throw new Error(`Missing Dutch answer on row ${rowIndex + 1}`);
      }
      song.questionNl = questionNl;
      song.answerNl = answerNl;
    }

    songs.push(song);
  }

  return songs;
}

/**
 * Converts a CET date (`YYYY-MM-DD`) and hourly slot (`HH:00-HH:00`, including
 * `23:00-00:00` midnight rollover) into Unix epoch seconds `[slotStartUtc, slotEndUtc]`.
 */
export function parseCetSlotToUtc(
  dateCet: string,
  timeSlotCet: string,
): { slotStartUtc: number; slotEndUtc: number } {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateCet);
  if (!dateMatch) {
    throw new Error(`Invalid CET date: "${dateCet}"`);
  }

  const slotMatch = /^(\d{2}):(\d{2})-(\d{2}):(\d{2})$/.exec(timeSlotCet);
  if (!slotMatch) {
    throw new Error(`Invalid CET time slot: "${timeSlotCet}"`);
  }

  const year = Number.parseInt(dateMatch[1]!, 10);
  const month = Number.parseInt(dateMatch[2]!, 10);
  const day = Number.parseInt(dateMatch[3]!, 10);
  const startHour = Number.parseInt(slotMatch[1]!, 10);
  const startMinute = Number.parseInt(slotMatch[2]!, 10);
  const endHour = Number.parseInt(slotMatch[3]!, 10);
  const endMinute = Number.parseInt(slotMatch[4]!, 10);

  const startLocalMs = Date.UTC(year, month - 1, day, startHour, startMinute, 0);
  let endLocalMs = Date.UTC(year, month - 1, day, endHour, endMinute, 0);

  // Midnight rollover (e.g., 23:00-00:00 -> next calendar day 00:00)
  if (endLocalMs <= startLocalMs) {
    endLocalMs += 24 * 3600 * 1000;
  }

  const slotStartUtc = Math.floor(startLocalMs / 1000) - CET_OFFSET_SEC;
  const slotEndUtc = Math.floor(endLocalMs / 1000) - CET_OFFSET_SEC;

  return { slotStartUtc, slotEndUtc };
}

export interface DurationCheckpointLike {
  durationSec: number;
}

/**
 * Builds a `durationLookup` function from a `data/song-durations.json` checkpoint map.
 * Invalid or non-positive values return `undefined` (falling back to 230s);
 * valid outliers are clamped to 90–900 seconds.
 */
export function createDurationLookup(
  checkpoint: Record<string, DurationCheckpointLike>,
): (song: RawCsvSong) => number | undefined {
  return (song: RawCsvSong): number | undefined => {
    const key = String(song.rank);
    if (!Object.prototype.hasOwnProperty.call(checkpoint, key)) {
      return undefined;
    }
    const raw = checkpoint[key]?.durationSec;
    if (typeof raw !== "number" || !Number.isFinite(raw) || raw <= 0) {
      return undefined;
    }
    return Math.min(
      MAX_SONG_DURATION_SEC,
      Math.max(MIN_SONG_DURATION_SEC, Math.round(raw)),
    );
  };
}

export interface BuildScheduleOptions {
  defaultDurationSec?: number;
  talkGapSec?: number;
  hourStartOffsetSec?: number;
  hourEndOffsetSec?: number;
  durationLookup?: (song: RawCsvSong) => number | undefined;
}

/**
 * Assigns sequential UTC song windows within each CET hourly slot (ordered
 * descending by rank). Regular hours span `:06:30`–`:56:00` by default
 * (`hourStartOffsetSec = 390`, `hourEndOffsetSec = 240`, `2970s` playable span).
 * When `hourEndOffsetSec` is omitted, the `#1` New Year's Eve finale slot uses
 * `0` end offset so the countdown runs up to midnight. If total durations plus
 * talk gaps exceed the playable span, durations and gaps are scaled
 * proportionally so every song fits inside the window. Trailing remainder after
 * the final song acts as end-of-hour intermission.
 */
export function buildSchedule(
  rows: RawCsvSong[],
  options: BuildScheduleOptions = {},
): ScheduledSong[] {
  const defaultDurationSec =
    options.defaultDurationSec ?? DEFAULT_SONG_DURATION_SEC;
  const talkGapSec = options.talkGapSec ?? DEFAULT_TALK_GAP_SEC;
  const rawStartOffsetSec =
    options.hourStartOffsetSec ?? DEFAULT_HOUR_START_OFFSET_SEC;
  const rawEndOffsetSec =
    options.hourEndOffsetSec ?? DEFAULT_HOUR_END_OFFSET_SEC;

  const groups = new Map<
    string,
    { slotStartUtc: number; slotEndUtc: number; songs: RawCsvSong[] }
  >();

  for (const song of rows) {
    const { slotStartUtc, slotEndUtc } = parseCetSlotToUtc(
      song.dateCet,
      song.timeSlotCet,
    );
    const key = `${slotStartUtc}:${slotEndUtc}`;
    let group = groups.get(key);
    if (!group) {
      group = { slotStartUtc, slotEndUtc, songs: [] };
      groups.set(key, group);
    }
    group.songs.push(song);
  }

  const sortedGroups = Array.from(groups.values()).sort(
    (a, b) => a.slotStartUtc - b.slotStartUtc,
  );

  const scheduled: ScheduledSong[] = [];

  for (const group of sortedGroups) {
    // Countdown order within the hour: rank DESC (e.g. 2000 -> 1999 -> ... -> 1)
    const songsInHour = [...group.songs].sort((a, b) => b.rank - a.rank);
    const slotSpan = group.slotEndUtc - group.slotStartUtc;
    const startOffsetSec = Number.isFinite(rawStartOffsetSec)
      ? Math.max(0, Math.min(Math.round(rawStartOffsetSec), Math.max(0, slotSpan - 1)))
      : 0;
    const isFinaleSlot =
      options.hourEndOffsetSec === undefined &&
      songsInHour.some((song) => song.rank === MIN_RANK);
    const effectiveRawEndOffsetSec = isFinaleSlot ? 0 : rawEndOffsetSec;
    const maxEndOffset = Math.max(0, slotSpan - startOffsetSec - 1);
    const endOffsetSec = Number.isFinite(effectiveRawEndOffsetSec)
      ? Math.max(0, Math.min(Math.round(effectiveRawEndOffsetSec), maxEndOffset))
      : 0;
    const slotPlayableEndUtc = group.slotEndUtc - endOffsetSec;
    const availableSpan = slotSpan - startOffsetSec - endOffsetSec;

    const rawDurations = songsInHour.map((song) => {
      const candidate = options.durationLookup?.(song);
      if (
        candidate === undefined ||
        !Number.isFinite(candidate) ||
        candidate <= 0
      ) {
        return defaultDurationSec;
      }
      return Math.max(1, Math.round(candidate));
    });

    const gapCount = Math.max(0, songsInHour.length - 1);
    const rawDurationSum = rawDurations.reduce((sum, d) => sum + d, 0);
    const rawTotal = rawDurationSum + gapCount * talkGapSec;

    let durations = rawDurations;
    let effectiveGap = talkGapSec;

    if (rawTotal > availableSpan && rawTotal > 0) {
      const scale = availableSpan / rawTotal;
      durations = rawDurations.map((d) => Math.max(1, Math.floor(d * scale)));
      effectiveGap = Math.floor(talkGapSec * scale);

      // Guard against edge-case rounding overflow from Math.max(1, ...)
      let total =
        durations.reduce((sum, d) => sum + d, 0) + gapCount * effectiveGap;
      while (total > availableSpan && effectiveGap > 0) {
        effectiveGap--;
        total -= gapCount;
      }
      if (total > availableSpan) {
        const overflow = total - availableSpan;
        const lastIdx = durations.length - 1;
        if (lastIdx >= 0) {
          durations[lastIdx] = Math.max(1, durations[lastIdx]! - overflow);
        }
      }
    }

    let cursor = group.slotStartUtc + startOffsetSec;
    for (let i = 0; i < songsInHour.length; i++) {
      const song = songsInHour[i]!;
      const durationSec = durations[i]!;
      const estimatedStartUtc = cursor;
      const estimatedEndUtc = Math.min(
        slotPlayableEndUtc,
        estimatedStartUtc + durationSec,
      );

      scheduled.push({
        ...song,
        points: difficultyToPoints(song.difficulty),
        slotStartUtc: group.slotStartUtc,
        slotEndUtc: group.slotEndUtc,
        durationSec: estimatedEndUtc - estimatedStartUtc,
        estimatedStartUtc,
        estimatedEndUtc,
      });

      cursor = estimatedEndUtc + (i < gapCount ? effectiveGap : 0);
    }
  }

  return scheduled;
}

export function escapeSqlString(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

function formatTranslationUpsertSql(song: ScheduledSong): string | null {
  if (!song.questionNl || !song.answerNl) {
    return null;
  }
  const values = [
    String(song.rank),
    "'nl'",
    escapeSqlString(song.questionNl),
    escapeSqlString(song.answerNl),
    "0",
  ].join(", ");
  return `INSERT INTO song_translations (song_rank, lang, question, answer, translated_at) VALUES (${values}) ON CONFLICT(song_rank, lang) DO UPDATE SET question = excluded.question, answer = excluded.answer, translated_at = excluded.translated_at;`;
}

export function generateTranslationsSeedSql(songs: ScheduledSong[]): string {
  const statements: string[] = [];
  for (const song of songs) {
    const stmt = formatTranslationUpsertSql(song);
    if (stmt) {
      statements.push(stmt);
    }
  }

  const header = [
    "-- Generated by scripts/generate-seed.ts from TOP 2000 2026 schedule CSV (NL translations)",
    `-- Total translations: ${statements.length}`,
  ];

  return statements.length > 0
    ? `${header.join("\n")}\n\n${statements.join("\n")}\n`
    : `${header.join("\n")}\n`;
}

export function generateSeedSql(songs: ScheduledSong[]): string {
  const header = [
    "-- Generated by scripts/generate-seed.ts from TOP 2000 2026 schedule CSV",
    `-- Total songs: ${songs.length}`,
  ];

  const statements = songs.map((song) => {
    const values = [
      String(song.rank),
      escapeSqlString(song.artist),
      escapeSqlString(song.title),
      String(song.year),
      escapeSqlString(song.dateCet),
      escapeSqlString(song.timeSlotCet),
      escapeSqlString(song.dateEet),
      escapeSqlString(song.timeSlotEet),
      String(song.slotStartUtc),
      String(song.slotEndUtc),
      String(song.durationSec),
      String(song.estimatedStartUtc),
      String(song.estimatedEndUtc),
      escapeSqlString(song.difficulty),
      String(song.points),
      escapeSqlString(song.question),
      escapeSqlString(song.answer),
    ].join(", ");

    return `INSERT INTO songs (rank, artist, title, year, date_cet, time_slot_cet, date_eet, time_slot_eet, slot_start_utc, slot_end_utc, duration_sec, estimated_start_utc, estimated_end_utc, difficulty, points, question, answer) VALUES (${values}) ON CONFLICT(rank) DO UPDATE SET artist = excluded.artist, title = excluded.title, year = excluded.year, date_cet = excluded.date_cet, time_slot_cet = excluded.time_slot_cet, date_eet = excluded.date_eet, time_slot_eet = excluded.time_slot_eet, slot_start_utc = excluded.slot_start_utc, slot_end_utc = excluded.slot_end_utc, duration_sec = excluded.duration_sec, estimated_start_utc = excluded.estimated_start_utc, estimated_end_utc = excluded.estimated_end_utc, difficulty = excluded.difficulty, points = excluded.points, question = excluded.question, answer = excluded.answer;`;
  });

  const translationStatements: string[] = [];
  for (const song of songs) {
    const stmt = formatTranslationUpsertSql(song);
    if (stmt) {
      translationStatements.push(stmt);
    }
  }

  if (translationStatements.length > 0) {
    return `${header.join("\n")}\n\n${statements.join("\n")}\n\n-- Dutch (NL) translations: ${translationStatements.length}\n${translationStatements.join("\n")}\n`;
  }

  return `${header.join("\n")}\n\n${statements.join("\n")}\n`;
}
