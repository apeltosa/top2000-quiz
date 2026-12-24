import { beforeEach, describe, expect, it } from "vitest";
import { createExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { buildSchedule } from "../src/shared/schedule-builder.ts";
import type { CurrentSongResponse, RawCsvSong } from "../src/shared/types.ts";
import { createApp } from "../src/worker/app.ts";
import {
  applyTestMigrations,
  seedFullSchedule,
  seedSongs,
} from "./helpers/test-db.ts";

const SAMPLE_SONGS: RawCsvSong[] = [
  {
    rank: 2000,
    artist: "The Doors",
    title: "Touch Me",
    year: 1969,
    dateCet: "2026-12-25",
    timeSlotCet: "00:00-01:00",
    dateEet: "2026-12-25",
    timeSlotEet: "01:00-02:00",
    difficulty: "Medium",
    question:
      'Which orchestral instrument plays the prominent solo in The Doors\' "Touch Me"?',
    answer: "Saxophone (played by Curtis Amy)",
  },
  {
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
  },
  {
    rank: 1,
    artist: "Queen",
    title: "Bohemian Rhapsody",
    year: 1975,
    dateCet: "2026-12-31",
    timeSlotCet: "23:00-00:00",
    dateEet: "2027-01-01",
    timeSlotEet: "00:00-01:00",
    difficulty: "Easy",
    question: 'On which 1975 Queen album does "Bohemian Rhapsody" appear?',
    answer: "A Night at the Opera",
  },
];

describe("GET /api/current", () => {
  beforeEach(async () => {
    await applyTestMigrations(env.DB);
  });

  it("returns pre_broadcast with upcoming #2000 before broadcast start", async () => {
    await seedSongs(buildSchedule(SAMPLE_SONGS), env.DB);
    const app = createApp({
      now: () => new Date("2026-12-22T12:00:00Z"),
    });

    const res = await app.request(
      "/api/current",
      undefined,
      env,
      createExecutionContext(),
    );
    expect(res.status).toBe(200);

    const body = (await res.json()) as CurrentSongResponse;
    expect(body.status).toBe("pre_broadcast");
    expect(body.source).toBe("schedule");
    expect(body.song).toBeNull();
    expect(body.attempt).toBeNull();
    expect(body.broadcastStartUtc).toBe(
      Date.UTC(2026, 11, 24, 23, 0, 0) / 1000,
    );
    expect(body.nextEventUtc).toBe(body.broadcastStartUtc);
    expect(body.upcomingSong?.rank).toBe(2000);
    expect(body.upcomingSong?.artist).toBe("The Doors");
    expect("officialAnswer" in (body.upcomingSong ?? {})).toBe(false);
  });

  it("returns playing song, upcoming teaser, and NEVER exposes officialAnswer", async () => {
    await seedSongs(buildSchedule(SAMPLE_SONGS), env.DB);
    const app = createApp();

    // 60 seconds into #2000 (starts at 2026-12-24T23:00:00Z)
    const res = await app.request(
      "/api/current?at=2026-12-24T23:01:00Z",
      undefined,
      env,
      createExecutionContext(),
    );
    expect(res.status).toBe(200);

    const body = (await res.json()) as CurrentSongResponse;
    expect(body.status).toBe("playing");
    expect(body.source).toBe("schedule");
    expect(body.song?.rank).toBe(2000);
    expect(body.song?.artist).toBe("The Doors");
    expect(body.song?.title).toBe("Touch Me");
    expect(body.song?.difficulty).toBe("Medium");
    expect(body.song?.points).toBe(2);
    expect(body.song?.question).toContain("orchestral instrument");
    expect(body.song?.officialAnswer).toBeUndefined();
    expect("officialAnswer" in (body.song ?? {})).toBe(false);
    expect(body.upcomingSong?.rank).toBe(1999);
    expect(body.nextEventUtc).toBe(body.song?.estimatedEndUtc);

    // Double-check the raw JSON payload never leaks the answer text
    expect(JSON.stringify(body)).not.toContain("Saxophone");
    expect(JSON.stringify(body)).not.toContain("Curtis Amy");
  });

  it("returns intermission during end-of-hour trailing remainder with next song", async () => {
    await seedSongs(buildSchedule(SAMPLE_SONGS), env.DB);
    const app = createApp();

    // At 2026-12-24T23:45:00Z, both #2000 and #1999 have ended within the 00:00-01:00 CET hour
    const epochSec = Date.UTC(2026, 11, 24, 23, 45, 0) / 1000;
    const res = await app.request(
      `/api/current?at=${epochSec}`,
      undefined,
      env,
      createExecutionContext(),
    );
    expect(res.status).toBe(200);

    const body = (await res.json()) as CurrentSongResponse;
    expect(body.status).toBe("intermission");
    expect(body.song).toBeNull();
    expect(body.upcomingSong?.rank).toBe(1);
    expect(body.nextEventUtc).toBe(body.upcomingSong?.estimatedStartUtc);
  });

  it("returns post_broadcast after the final slot ends on 2027-01-01 EET", async () => {
    await seedSongs(buildSchedule(SAMPLE_SONGS), env.DB);
    const app = createApp();

    // Final slot ends at 2026-12-31T23:00:00Z (2027-01-01 01:00 EET)
    const res = await app.request(
      "/api/current?at=2026-12-31T23:00:00Z",
      undefined,
      env,
      createExecutionContext(),
    );
    expect(res.status).toBe(200);

    const body = (await res.json()) as CurrentSongResponse;
    expect(body.status).toBe("post_broadcast");
    expect(body.song).toBeNull();
    expect(body.upcomingSong).toBeNull();
    expect(body.nextEventUtc).toBeNull();
  });

  it("returns 400 JSON error for invalid at parameter", async () => {
    await seedSongs(buildSchedule(SAMPLE_SONGS), env.DB);
    const app = createApp();

    const res = await app.request(
      "/api/current?at=not-a-timestamp",
      undefined,
      env,
      createExecutionContext(),
    );
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string };
    expect(body.error).toMatch(/invalid/i);
  });

  it("seeds all 2,000 songs from db/seed.sql and serves #1 Queen during Dec 31 midnight rollover", async () => {
    await seedFullSchedule(env.DB);

    const countRow = await env.DB.prepare(
      "SELECT COUNT(*) AS count FROM songs",
    ).first<{ count: number }>();
    expect(countRow?.count).toBe(2000);

    const app = createApp();
    // #1 Queen plays during the Dec 31 23:00-00:00 CET (2027-01-01 00:00-01:00 EET) rollover
    const queenRow = await env.DB.prepare(
      "SELECT estimated_start_utc FROM songs WHERE rank = 1",
    ).first<{ estimated_start_utc: number }>();
    expect(queenRow).not.toBeNull();
    const res = await app.request(
      `/api/current?at=${queenRow!.estimated_start_utc + 10}`,
      undefined,
      env,
      createExecutionContext(),
    );
    expect(res.status).toBe(200);

    const body = (await res.json()) as CurrentSongResponse;
    expect(body.status).toBe("playing");
    expect(body.song?.rank).toBe(1);
    expect(body.song?.artist).toBe("Queen");
    expect(body.song?.title).toBe("Bohemian Rhapsody");
    expect(body.song?.dateEet).toBe("2027-01-01");
    expect(body.song?.officialAnswer).toBeUndefined();
    expect(JSON.stringify(body)).not.toContain("A Night at the Opera");
    expect(body.upcomingSong).toBeNull();
  });
});
