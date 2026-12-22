import { describe, expect, it } from "vitest";
import {
  DEFAULT_SONG_DURATION_SEC,
  DEFAULT_TALK_GAP_SEC,
  buildSchedule,
  escapeSqlString,
  generateSeedSql,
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
    expect(scheduled[0]?.estimatedStartUtc).toBe(slotStart);
    expect(scheduled[0]?.estimatedEndUtc).toBe(
      slotStart + DEFAULT_SONG_DURATION_SEC,
    );
    expect(scheduled[1]?.estimatedStartUtc).toBe(
      slotStart + DEFAULT_SONG_DURATION_SEC + DEFAULT_TALK_GAP_SEC,
    );
    expect(scheduled[2]?.estimatedEndUtc).toBe(
      slotStart + 3 * DEFAULT_SONG_DURATION_SEC + 2 * DEFAULT_TALK_GAP_SEC,
    );
    // Trailing remainder leaves room for intermission
    expect(scheduled[2]!.estimatedEndUtc).toBeLessThan(scheduled[2]!.slotEndUtc);
  });

  it("proportionally scales song durations and gaps when a slot exceeds 3600s", () => {
    // 16 songs * 230s + 15 * 15s = 3905s > 3600s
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
        current.slotStartUtc,
      );
      expect(current.estimatedEndUtc).toBeLessThanOrEqual(current.slotEndUtc);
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
    expect(sql).toContain("INSERT OR REPLACE INTO songs");
  });
});
