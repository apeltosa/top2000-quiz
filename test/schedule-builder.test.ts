import { describe, expect, it } from "vitest";
import {
  DEFAULT_HOUR_END_OFFSET_SEC,
  DEFAULT_HOUR_START_OFFSET_SEC,
  DEFAULT_SONG_DURATION_SEC,
  DEFAULT_TALK_GAP_SEC,
  HOUR_SECONDS,
  buildSchedule,
  createDurationLookup,
  escapeSqlString,
  generateSeedSql,
  generateTranslationsSeedSql,
  parseCetSlotToUtc,
  parseCsv,
  parseScheduleCsv,
} from "../src/shared/schedule-builder.ts";
import type { RawCsvSong } from "../src/shared/types.ts";

function makeSong(overrides: Partial<RawCsvSong> = {}): RawCsvSong {
  return {
    rank: 2000,
    artist: "The Doors",
    title: "Touch Me",
    year: 1969,
    dateCet: "2026-12-25",
    timeSlotCet: "00:00-01:00",
    dateEet: "2026-12-25",
    timeSlotEet: "01:00-02:00",
    difficulty: "Medium",
    question: "Which instrument plays the solo?",
    answer: "Saxophone",
    ...overrides,
  };
}

describe("parseCsv", () => {
  it("handles CRLF, quoted commas, escaped quotes, and UTF-8 diacritics without trailing newline", () => {
    const csv = [
      "Rank,Artist,Title,Trivia Question,Answer",
      '1999,Gilbert Bécaud,Nathalie,"In which city is ""Nathalie"" set?","Moscow, Russia"',
      "1998,BLØF,Zoutelande,Who sings it?,BLØF & Geike",
    ].join("\r\n");

    const rows = parseCsv(csv);
    expect(rows).toEqual([
      ["Rank", "Artist", "Title", "Trivia Question", "Answer"],
      [
        "1999",
        "Gilbert Bécaud",
        "Nathalie",
        'In which city is "Nathalie" set?',
        "Moscow, Russia",
      ],
      ["1998", "BLØF", "Zoutelande", "Who sings it?", "BLØF & Geike"],
    ]);
  });
});

describe("parseScheduleCsv", () => {
  it("parses rows into typed RawCsvSong entries and preserves non-ASCII text", () => {
    const csv = [
      "Rank,Artist,Title,Year,Date (CET),Time Slot (CET),Date (EET),Time Slot (EET),Difficulty,Trivia Question,Answer",
      '1999,Gilbert Bécaud,Nathalie,1964,2026-12-25,00:00-01:00,2026-12-25,01:00-02:00,Easy,"In which Russian city does the story of Gilbert Bécaud\'s ""Nathalie"" take place?",Moscow (Red Square)',
      '1,Queen,Bohemian Rhapsody,1975,2026-12-31,23:00-00:00,2027-01-01,00:00-01:00,Easy,"On which 1975 Queen album does ""Bohemian Rhapsody"" appear?",A Night at the Opera',
    ].join("\r\n");

    const songs = parseScheduleCsv(csv);
    expect(songs).toHaveLength(2);
    expect(songs[0]).toEqual({
      rank: 1999,
      artist: "Gilbert Bécaud",
      title: "Nathalie",
      year: 1964,
      dateCet: "2026-12-25",
      timeSlotCet: "00:00-01:00",
      dateEet: "2026-12-25",
      timeSlotEet: "01:00-02:00",
      difficulty: "Easy",
      question:
        'In which Russian city does the story of Gilbert Bécaud\'s "Nathalie" take place?',
      answer: "Moscow (Red Square)",
    });
    expect(songs[1]?.dateEet).toBe("2027-01-01");
  });

  it("throws on malformed difficulty values", () => {
    const csv = [
      "Rank,Artist,Title,Year,Date (CET),Time Slot (CET),Date (EET),Time Slot (EET),Difficulty,Trivia Question,Answer",
      "10,Artist,Title,2000,2026-12-25,00:00-01:00,2026-12-25,01:00-02:00,Extreme,Q?,A",
    ].join("\r\n");

    expect(() => parseScheduleCsv(csv)).toThrow(/difficulty/i);
  });

  it("parses 13-column CSVs including Dutch trivia question and answer columns", () => {
    const csv = [
      "Rank,Artist,Title,Year,Date (CET),Time Slot (CET),Date (EET),Time Slot (EET),Difficulty,Trivia Question,Answer,Trivia Question (NL),Answer (NL)",
      '2000,The Doors,Touch Me,1969,2026-12-25,00:00-01:00,2026-12-25,01:00-02:00,Medium,"Which instrument?",Saxophone,"Welk instrument?",Saxofoon',
    ].join("\r\n");

    const songs = parseScheduleCsv(csv);
    expect(songs).toHaveLength(1);
    expect(songs[0]?.questionNl).toBe("Welk instrument?");
    expect(songs[0]?.answerNl).toBe("Saxofoon");
  });

  it("throws when 13-column CSV rows are missing Dutch question or answer", () => {
    const missingQ = [
      "Rank,Artist,Title,Year,Date (CET),Time Slot (CET),Date (EET),Time Slot (EET),Difficulty,Trivia Question,Answer,Trivia Question (NL),Answer (NL)",
      "2000,The Doors,Touch Me,1969,2026-12-25,00:00-01:00,2026-12-25,01:00-02:00,Medium,Q?,A,   ,Saxofoon",
    ].join("\r\n");
    expect(() => parseScheduleCsv(missingQ)).toThrow(/Dutch question/i);

    const missingA = [
      "Rank,Artist,Title,Year,Date (CET),Time Slot (CET),Date (EET),Time Slot (EET),Difficulty,Trivia Question,Answer,Trivia Question (NL),Answer (NL)",
      "2000,The Doors,Touch Me,1969,2026-12-25,00:00-01:00,2026-12-25,01:00-02:00,Medium,Q?,A,Welk instrument?,",
    ].join("\r\n");
    expect(() => parseScheduleCsv(missingA)).toThrow(/Dutch answer/i);
  });

  it("generates song_translations SQL statements from Dutch columns", () => {
    const scheduled = buildSchedule([
      makeSong({
        rank: 2000,
        questionNl: "Welk instrument speelt de solo in The Doors' \"Touch Me\"?",
        answerNl: "Saxofoon",
      }),
    ]);

    const fullSql = generateSeedSql(scheduled);
    expect(fullSql).toContain("INSERT INTO songs");
    expect(fullSql).toContain("ON CONFLICT(rank) DO UPDATE SET");
    expect(fullSql).not.toContain("INSERT OR REPLACE");
    expect(fullSql).toContain(
      "INSERT INTO song_translations (song_rank, lang, question, answer, translated_at) VALUES (2000, 'nl', 'Welk instrument speelt de solo in The Doors'' \"Touch Me\"?', 'Saxofoon', 0) ON CONFLICT(song_rank, lang) DO UPDATE SET question = excluded.question, answer = excluded.answer, translated_at = excluded.translated_at;",
    );

    const nlOnlySql = generateTranslationsSeedSql(scheduled);
    expect(nlOnlySql).not.toContain("INSERT INTO songs");
    expect(nlOnlySql).not.toContain("INSERT OR REPLACE");
    expect(nlOnlySql).toContain(
      "INSERT INTO song_translations (song_rank, lang, question, answer, translated_at) VALUES (2000, 'nl', 'Welk instrument speelt de solo in The Doors'' \"Touch Me\"?', 'Saxofoon', 0) ON CONFLICT(song_rank, lang) DO UPDATE SET question = excluded.question, answer = excluded.answer, translated_at = excluded.translated_at;",
    );
  });
});

describe("parseCetSlotToUtc", () => {
  it("converts broadcast start 2026-12-25 00:00-01:00 CET to UTC epoch seconds", () => {
    const { slotStartUtc, slotEndUtc } = parseCetSlotToUtc(
      "2026-12-25",
      "00:00-01:00",
    );
    expect(slotStartUtc).toBe(Date.UTC(2026, 11, 24, 23, 0, 0) / 1000);
    expect(slotEndUtc).toBe(Date.UTC(2026, 11, 25, 0, 0, 0) / 1000);
  });

  it("handles Dec 31 23:00-00:00 CET midnight rollover into 2027-01-01 00:00-01:00 EET", () => {
    const { slotStartUtc, slotEndUtc } = parseCetSlotToUtc(
      "2026-12-31",
      "23:00-00:00",
    );
    // 23:00 CET (+01:00) == 22:00Z on Dec 31 == 00:00 EET (+02:00) on Jan 1 2027
    expect(slotStartUtc).toBe(Date.UTC(2026, 11, 31, 22, 0, 0) / 1000);
    expect(slotEndUtc).toBe(Date.UTC(2026, 11, 31, 23, 0, 0) / 1000);
    expect(slotEndUtc - slotStartUtc).toBe(3600);
  });
});

describe("buildSchedule", () => {
  it("orders songs descending by rank within each slot with default duration and talk gap", () => {
    const songs = [
      makeSong({ rank: 1998, difficulty: "Hard" }),
      makeSong({ rank: 2000, difficulty: "Medium" }),
      makeSong({ rank: 1999, difficulty: "Easy" }),
    ];

    const scheduled = buildSchedule(songs);
    expect(scheduled.map((s) => s.rank)).toEqual([2000, 1999, 1998]);
    expect(scheduled.map((s) => s.points)).toEqual([2, 1, 3]);

    const slotStart = Date.UTC(2026, 11, 24, 23, 0, 0) / 1000;
    const firstSongStart = slotStart + DEFAULT_HOUR_START_OFFSET_SEC;
    expect(scheduled[0]?.slotStartUtc).toBe(slotStart);
    expect(scheduled[0]?.estimatedStartUtc).toBe(firstSongStart);
    expect(scheduled[0]?.estimatedEndUtc).toBe(
      firstSongStart + DEFAULT_SONG_DURATION_SEC,
    );
    expect(scheduled[1]?.estimatedStartUtc).toBe(
      firstSongStart + DEFAULT_SONG_DURATION_SEC + DEFAULT_TALK_GAP_SEC,
    );
    expect(scheduled[2]?.estimatedEndUtc).toBe(
      firstSongStart + 3 * DEFAULT_SONG_DURATION_SEC + 2 * DEFAULT_TALK_GAP_SEC,
    );
    // Trailing remainder leaves room for intermission
    expect(scheduled[2]!.estimatedEndUtc).toBeLessThan(scheduled[2]!.slotEndUtc);
  });

  it("proportionally scales song durations and gaps when a slot exceeds the playable window (2970s)", () => {
    // 16 songs * 230s + 15 * 15s = 3905s > 2970s
    const songs: RawCsvSong[] = Array.from({ length: 16 }, (_, i) =>
      makeSong({
        rank: 1988 - i,
        dateCet: "2026-12-25",
        timeSlotCet: "01:00-02:00",
        dateEet: "2026-12-25",
        timeSlotEet: "02:00-03:00",
      }),
    );

    const scheduled = buildSchedule(songs);
    expect(scheduled).toHaveLength(16);

    for (let i = 0; i < scheduled.length; i++) {
      const current = scheduled[i]!;
      expect(current.durationSec).toBeGreaterThan(0);
      expect(current.durationSec).toBeLessThan(DEFAULT_SONG_DURATION_SEC);
      expect(current.estimatedStartUtc).toBeGreaterThanOrEqual(
        current.slotStartUtc + DEFAULT_HOUR_START_OFFSET_SEC,
      );
      expect(current.estimatedEndUtc).toBeLessThanOrEqual(
        current.slotEndUtc - DEFAULT_HOUR_END_OFFSET_SEC,
      );
      if (i > 0) {
        expect(current.estimatedStartUtc).toBeGreaterThanOrEqual(
          scheduled[i - 1]!.estimatedEndUtc,
        );
      }
    }
  });

  it("escapes single quotes in SQL seed generation", () => {
    expect(escapeSqlString("Danny Vera's \"Best\"")).toBe(
      "'Danny Vera''s \"Best\"'",
    );

    const scheduled = buildSchedule([
      makeSong({
        rank: 1998,
        artist: "Danny Vera",
        title: "The Devil's Son",
        question: "What's the album?",
        answer: "Distant Rumble",
      }),
    ]);

    const sql = generateSeedSql(scheduled);
    expect(sql).toContain("'The Devil''s Son'");
    expect(sql).toContain("'What''s the album?'");
    expect(sql).toContain("INSERT INTO songs");
    expect(sql).toContain("ON CONFLICT(rank) DO UPDATE SET");
    expect(sql).not.toContain("INSERT OR REPLACE");
  });

  it("uses enriched durations with 230s fallback, 15s talk gaps, and leaves trailing intermission when under 3600s", () => {
    const songs = [
      makeSong({ rank: 2000, title: "Touch Me" }),
      makeSong({ rank: 1999, title: "Nathalie" }),
      makeSong({ rank: 1998, title: "Missing Duration" }),
      makeSong({ rank: 1997, title: "Bad Duration" }),
    ];

    const durations = new Map<number, number>([
      [2000, 190],
      [1999, 247],
      [1997, 0],
    ]);

    const scheduled = buildSchedule(songs, {
      durationLookup: (song) => durations.get(song.rank),
      talkGapSec: 15,
    });

    const slotStart = Date.UTC(2026, 11, 24, 23, 0, 0) / 1000;
    const firstSongStart = slotStart + DEFAULT_HOUR_START_OFFSET_SEC;
    const slotEnd = slotStart + HOUR_SECONDS;

    expect(scheduled.map((s) => s.durationSec)).toEqual([190, 247, 230, 230]);
    expect(scheduled[0]?.estimatedStartUtc).toBe(firstSongStart);
    expect(scheduled[0]?.estimatedEndUtc).toBe(firstSongStart + 190);
    expect(scheduled[1]?.estimatedStartUtc).toBe(firstSongStart + 190 + 15);
    expect(scheduled[1]?.estimatedEndUtc).toBe(firstSongStart + 190 + 15 + 247);
    expect(scheduled[2]?.estimatedStartUtc).toBe(
      firstSongStart + 190 + 15 + 247 + 15,
    );
    expect(scheduled[3]?.estimatedEndUtc).toBe(
      firstSongStart + 190 + 247 + 230 + 230 + 3 * 15,
    );
    // Trailing intermission window
    expect(slotEnd - scheduled[3]!.estimatedEndUtc).toBe(
      HOUR_SECONDS - DEFAULT_HOUR_START_OFFSET_SEC - (190 + 247 + 230 + 230 + 45),
    );

    const sql = generateSeedSql(scheduled);
    expect(sql).toContain(`, 190, ${firstSongStart}, ${firstSongStart + 190},`);
  });

  it("does not scale when total durations plus gaps equal exactly 2970s", () => {
    // 3 songs: 980 + 15 + 980 + 15 + 980 = 2970
    const songs = [
      makeSong({ rank: 300 }),
      makeSong({ rank: 299 }),
      makeSong({ rank: 298 }),
    ];

    const scheduled = buildSchedule(songs, {
      durationLookup: () => 980,
      talkGapSec: 15,
    });

    expect(scheduled.map((s) => s.durationSec)).toEqual([980, 980, 980]);
    expect(scheduled[0]!.estimatedStartUtc).toBe(
      scheduled[0]!.slotStartUtc + DEFAULT_HOUR_START_OFFSET_SEC,
    );
    expect(scheduled[1]!.estimatedStartUtc - scheduled[0]!.estimatedEndUtc).toBe(
      15,
    );
    expect(scheduled[2]!.estimatedEndUtc).toBe(
      scheduled[2]!.slotEndUtc - DEFAULT_HOUR_END_OFFSET_SEC,
    );
  });

  it("supports configurable talk gap and scales both durations and gaps proportionally above 2970s", () => {
    // 10 songs * 400s + 9 * 20s = 4180s > 2970s
    const songs: RawCsvSong[] = Array.from({ length: 10 }, (_, i) =>
      makeSong({
        rank: 500 - i,
      }),
    );

    const scheduled = buildSchedule(songs, {
      durationLookup: () => 400,
      talkGapSec: 20,
    });

    const expectedScale =
      (HOUR_SECONDS -
        DEFAULT_HOUR_START_OFFSET_SEC -
        DEFAULT_HOUR_END_OFFSET_SEC) /
      4180;
    const expectedDuration = Math.floor(400 * expectedScale);
    const expectedGap = Math.floor(20 * expectedScale);

    expect(scheduled[0]?.durationSec).toBe(expectedDuration);
    expect(scheduled[1]!.estimatedStartUtc - scheduled[0]!.estimatedEndUtc).toBe(
      expectedGap,
    );
    expect(scheduled[scheduled.length - 1]!.estimatedEndUtc).toBeLessThanOrEqual(
      scheduled[0]!.slotEndUtc - DEFAULT_HOUR_END_OFFSET_SEC,
    );
  });

  it("supports overriding hourStartOffsetSec (default 390s / :06:30 past)", () => {
    const slotStart = Date.UTC(2026, 11, 24, 23, 0, 0) / 1000;
    const defaultScheduled = buildSchedule([makeSong({ rank: 2000 })]);
    expect(defaultScheduled[0]?.estimatedStartUtc).toBe(slotStart + 390);

    const zeroOffsetScheduled = buildSchedule([makeSong({ rank: 2000 })], {
      hourStartOffsetSec: 0,
    });
    expect(zeroOffsetScheduled[0]?.estimatedStartUtc).toBe(slotStart);
  });

  it("applies default hourEndOffsetSec (240s / :56:00), supports override, and omits it for the #1 finale slot", () => {
    const regularSongs = [
      makeSong({ rank: 300 }),
      makeSong({ rank: 299 }),
      makeSong({ rank: 298 }),
    ];
    const regularDefault = buildSchedule(regularSongs, {
      durationLookup: () => 1070,
      talkGapSec: 0,
    });
    // 1070 * 3 = 3210s > 2970s playable window, so regular hour ends at :56:00
    expect(regularDefault[regularDefault.length - 1]!.estimatedEndUtc).toBeLessThanOrEqual(
      regularDefault[0]!.slotEndUtc - DEFAULT_HOUR_END_OFFSET_SEC,
    );

    const regularNoEndBuffer = buildSchedule(regularSongs, {
      durationLookup: () => 1070,
      talkGapSec: 0,
      hourEndOffsetSec: 0,
    });
    // 390 + 1070 * 3 = 3600s exactly when end offset is overridden to 0
    expect(
      regularNoEndBuffer[regularNoEndBuffer.length - 1]!.estimatedEndUtc,
    ).toBe(regularNoEndBuffer[0]!.slotEndUtc);

    const finaleSongs = [
      makeSong({
        rank: 3,
        dateCet: "2026-12-31",
        timeSlotCet: "23:00-00:00",
        dateEet: "2027-01-01",
        timeSlotEet: "00:00-01:00",
      }),
      makeSong({
        rank: 2,
        dateCet: "2026-12-31",
        timeSlotCet: "23:00-00:00",
        dateEet: "2027-01-01",
        timeSlotEet: "00:00-01:00",
      }),
      makeSong({
        rank: 1,
        dateCet: "2026-12-31",
        timeSlotCet: "23:00-00:00",
        dateEet: "2027-01-01",
        timeSlotEet: "00:00-01:00",
      }),
    ];
    const finaleDefault = buildSchedule(finaleSongs, {
      durationLookup: () => 1070,
      talkGapSec: 0,
    });
    // #1 finale omits end-of-hour buffer so it runs up to midnight (slotEndUtc)
    expect(finaleDefault[finaleDefault.length - 1]!.estimatedEndUtc).toBe(
      finaleDefault[0]!.slotEndUtc,
    );
  });
});

describe("createDurationLookup", () => {
  it("reads checkpoint entries, clamps outliers to 90-900s, and falls back to undefined for missing/invalid ranks", () => {
    const lookup = createDurationLookup({
      "2000": { durationSec: 190 },
      "1999": { durationSec: 30 },
      "1998": { durationSec: 1400 },
      "1997": { durationSec: Number.NaN },
      "1996": { durationSec: -10 },
    });

    expect(lookup(makeSong({ rank: 2000 }))).toBe(190);
    expect(lookup(makeSong({ rank: 1999 }))).toBe(90);
    expect(lookup(makeSong({ rank: 1998 }))).toBe(900);
    expect(lookup(makeSong({ rank: 1997 }))).toBeUndefined();
    expect(lookup(makeSong({ rank: 1996 }))).toBeUndefined();
    expect(lookup(makeSong({ rank: 1995 }))).toBeUndefined();
  });
});
