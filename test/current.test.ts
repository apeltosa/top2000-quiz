import { beforeEach, describe, expect, it } from "vitest";
import { createExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { DEFAULT_HOUR_START_OFFSET_SEC } from "../src/shared/constants.ts";
import {
  buildSchedule,
  generateSeedSql,
} from "../src/shared/schedule-builder.ts";
import type {
  CurrentSongResponse,
  PlayerResponse,
  RawCsvSong,
} from "../src/shared/types.ts";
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
    await env.DB.batch([
      env.DB.prepare("DELETE FROM question_views"),
      env.DB.prepare("DELETE FROM answers"),
      env.DB.prepare("DELETE FROM players"),
      env.DB.prepare("DELETE FROM live_cache"),
      env.DB.prepare("DELETE FROM songs"),
    ]);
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
    expect(body.isDoublePointsDay).toBe(false);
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

    // 60 seconds into #2000 (starts at 2026-12-24T23:06:30Z)
    const res = await app.request(
      "/api/current?at=2026-12-24T23:07:30Z",
      undefined,
      env,
      createExecutionContext(),
    );
    expect(res.status).toBe(200);

    const body = (await res.json()) as CurrentSongResponse;
    expect(body.status).toBe("playing");
    expect(body.isDoublePointsDay).toBe(false);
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

  it("returns intermission during the first 6.5 minutes of the hour before the :06:30 start", async () => {
    await seedSongs(buildSchedule(SAMPLE_SONGS), env.DB);
    const app = createApp();

    const res = await app.request(
      "/api/current?at=2026-12-24T23:02:00Z",
      undefined,
      env,
      createExecutionContext(),
    );
    expect(res.status).toBe(200);

    const body = (await res.json()) as CurrentSongResponse;
    expect(body.status).toBe("intermission");
    expect(body.source).toBe("schedule");
    expect(body.song).toBeNull();
    expect(body.upcomingSong?.rank).toBe(2000);
    expect(body.nextEventUtc).toBe(Date.UTC(2026, 11, 24, 23, 6, 30) / 1000);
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
    expect(body.isDoublePointsDay).toBe(false);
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
    expect(body.isDoublePointsDay).toBe(true);
    expect(body.song?.rank).toBe(1);
    expect(body.song?.artist).toBe("Queen");
    expect(body.song?.title).toBe("Bohemian Rhapsody");
    expect(body.song?.dateEet).toBe("2027-01-01");
    expect(body.song?.officialAnswer).toBeUndefined();
    expect(JSON.stringify(body)).not.toContain("A Night at the Opera");
    expect(body.upcomingSong).toBeNull();
  });

  it("records questionShownAt idempotently for live and schedule playing songs when playerId is valid and no explicit at is provided", async () => {
    const scheduled = buildSchedule(SAMPLE_SONGS);
    await seedSongs(scheduled, env.DB);
    const song2000 = scheduled.find((s) => s.rank === 2000)!;
    const song1999 = scheduled.find((s) => s.rank === 1999)!;

    let currentSec = song2000.estimatedStartUtc + 10;
    const scheduleApp = createApp({
      now: () => new Date(currentSec * 1000),
      fetchLiveFeed: async () =>
        new Response(JSON.stringify({ data: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    });

    const playerRes = await scheduleApp.request(
      "/api/players",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayName: "Speedy" }),
      },
      env,
      createExecutionContext(),
    );
    expect(playerRes.status).toBe(201);
    const player = (await playerRes.json()) as PlayerResponse;

    // First poll in schedule mode records first_shown_at
    const firstScheduleRes = await scheduleApp.request(
      `/api/current?playerId=${player.id}`,
      undefined,
      env,
      createExecutionContext(),
    );
    expect(firstScheduleRes.status).toBe(200);
    const firstScheduleBody =
      (await firstScheduleRes.json()) as CurrentSongResponse;
    expect(firstScheduleBody.source).toBe("schedule");
    expect(firstScheduleBody.song?.rank).toBe(2000);
    expect(firstScheduleBody.questionShownAt).toBe(currentSec);

    // Subsequent poll later keeps original questionShownAt unchanged
    const initialShownAt = currentSec;
    currentSec += 8;
    const secondScheduleRes = await scheduleApp.request(
      `/api/current?playerId=${player.id}`,
      undefined,
      env,
      createExecutionContext(),
    );
    expect(secondScheduleRes.status).toBe(200);
    const secondScheduleBody =
      (await secondScheduleRes.json()) as CurrentSongResponse;
    expect(secondScheduleBody.questionShownAt).toBe(initialShownAt);

    // Live-matched song records first_shown_at and stays idempotent across polls
    let liveSec = song1999.estimatedStartUtc + 5;
    const liveApp = createApp({
      now: () => new Date(liveSec * 1000),
      fetchLiveFeed: async () =>
        new Response(
          JSON.stringify({
            data: [{ artist: "Gilbert Bécaud", title: "Nathalie" }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
    });

    const firstLiveRes = await liveApp.request(
      `/api/current?playerId=${player.id}`,
      undefined,
      env,
      createExecutionContext(),
    );
    expect(firstLiveRes.status).toBe(200);
    const firstLiveBody = (await firstLiveRes.json()) as CurrentSongResponse;
    expect(firstLiveBody.source).toBe("live");
    expect(firstLiveBody.song?.rank).toBe(1999);
    expect(firstLiveBody.questionShownAt).toBe(liveSec);

    const initialLiveShownAt = liveSec;
    liveSec += 12;
    const secondLiveRes = await liveApp.request(
      `/api/current?playerId=${player.id}`,
      undefined,
      env,
      createExecutionContext(),
    );
    expect(secondLiveRes.status).toBe(200);
    const secondLiveBody = (await secondLiveRes.json()) as CurrentSongResponse;
    expect(secondLiveBody.questionShownAt).toBe(initialLiveShownAt);
  });

  it("returns questionShownAt: null for unknown playerId, missing playerId, explicit at, preview mode, and non-playing states", async () => {
    const scheduled = buildSchedule(SAMPLE_SONGS);
    await seedSongs(scheduled, env.DB);
    const song2000 = scheduled.find((s) => s.rank === 2000)!;

    const app = createApp({
      now: () => new Date((song2000.estimatedStartUtc + 10) * 1000),
      fetchLiveFeed: async () =>
        new Response(JSON.stringify({ data: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    });

    const playerRes = await app.request(
      "/api/players",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayName: "Observer" }),
      },
      env,
      createExecutionContext(),
    );
    const player = (await playerRes.json()) as PlayerResponse;

    // Unknown playerId does not throw FK error and returns null
    const unknownRes = await app.request(
      "/api/current?playerId=00000000-0000-4000-8000-000000000000",
      undefined,
      env,
      createExecutionContext(),
    );
    expect(unknownRes.status).toBe(200);
    expect(((await unknownRes.json()) as CurrentSongResponse).questionShownAt).toBeNull();

    // Missing playerId returns null
    const missingRes = await app.request(
      "/api/current",
      undefined,
      env,
      createExecutionContext(),
    );
    expect(missingRes.status).toBe(200);
    expect(((await missingRes.json()) as CurrentSongResponse).questionShownAt).toBeNull();

    // Explicit ?at= returns null and does not record a view
    const explicitAtRes = await app.request(
      `/api/current?playerId=${player.id}&at=${song2000.estimatedStartUtc + 10}`,
      undefined,
      env,
      createExecutionContext(),
    );
    expect(explicitAtRes.status).toBe(200);
    expect(((await explicitAtRes.json()) as CurrentSongResponse).questionShownAt).toBeNull();

    // Verify explicit ?at= did not persist a view by querying later without ?at=
    const laterNowSec = song2000.estimatedStartUtc + 40;
    const laterApp = createApp({
      now: () => new Date(laterNowSec * 1000),
      fetchLiveFeed: async () =>
        new Response(JSON.stringify({ data: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    });
    const afterExplicitRes = await laterApp.request(
      `/api/current?playerId=${player.id}`,
      undefined,
      env,
      createExecutionContext(),
    );
    expect(afterExplicitRes.status).toBe(200);
    expect(((await afterExplicitRes.json()) as CurrentSongResponse).questionShownAt).toBe(
      laterNowSec,
    );

    // Preview mode returns null
    const previewRes = await app.request(
      `/api/current?demo=1&rank=2000&playerId=${player.id}`,
      undefined,
      env,
      createExecutionContext(),
    );
    expect(previewRes.status).toBe(200);
    expect(((await previewRes.json()) as CurrentSongResponse).questionShownAt).toBeNull();

    // Non-playing states return null
    const preApp = createApp({ now: () => new Date("2026-12-22T12:00:00Z") });
    const preRes = await preApp.request(
      `/api/current?playerId=${player.id}`,
      undefined,
      env,
      createExecutionContext(),
    );
    const preBody = (await preRes.json()) as CurrentSongResponse;
    expect(preBody.status).toBe("pre_broadcast");
    expect(preBody.questionShownAt).toBeNull();

    const intermissionEpoch = Date.UTC(2026, 11, 24, 23, 45, 0) / 1000;
    const intermissionApp = createApp({
      now: () => new Date(intermissionEpoch * 1000),
      fetchLiveFeed: async () =>
        new Response(JSON.stringify({ data: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    });
    const intermissionRes = await intermissionApp.request(
      `/api/current?playerId=${player.id}`,
      undefined,
      env,
      createExecutionContext(),
    );
    const intermissionBody = (await intermissionRes.json()) as CurrentSongResponse;
    expect(intermissionBody.status).toBe("intermission");
    expect(intermissionBody.questionShownAt).toBeNull();

    const postApp = createApp({ now: () => new Date("2027-01-02T00:00:00Z") });
    const postRes = await postApp.request(
      `/api/current?playerId=${player.id}`,
      undefined,
      env,
      createExecutionContext(),
    );
    const postBody = (await postRes.json()) as CurrentSongResponse;
    expect(postBody.status).toBe("post_broadcast");
    expect(postBody.questionShownAt).toBeNull();
  });

  it("re-seeding with generateSeedSql updates song timestamps in place without affecting answers, question_views, or live_cache", async () => {
    const oldSchedule = buildSchedule(SAMPLE_SONGS, { hourStartOffsetSec: 0 });
    await seedSongs(oldSchedule, env.DB);
    const old2000 = oldSchedule.find((s) => s.rank === 2000)!;
    const old1999 = oldSchedule.find((s) => s.rank === 1999)!;

    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO players (id, display_name, created_at) VALUES (?1, ?2, ?3)",
      ).bind("player-reseed", "Alice", old2000.estimatedStartUtc),
      env.DB.prepare(
        `INSERT INTO answers (
           player_id, song_rank, submitted_text, is_correct,
           points_awarded, speed_bonus, match_method, is_demo, submitted_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)`,
      ).bind(
        "player-reseed",
        2000,
        "Saxophone",
        1,
        4,
        1,
        "exact",
        0,
        old2000.estimatedStartUtc + 5,
      ),
      env.DB.prepare(
        "INSERT INTO question_views (player_id, song_rank, first_shown_at) VALUES (?1, ?2, ?3)",
      ).bind("player-reseed", 2000, old2000.estimatedStartUtc + 2),
      // Unanswered song: INSERT OR REPLACE would cascade-delete this row
      env.DB.prepare(
        "INSERT INTO question_views (player_id, song_rank, first_shown_at) VALUES (?1, ?2, ?3)",
      ).bind("player-reseed", 1999, old1999.estimatedStartUtc + 3),
      env.DB.prepare(
        `INSERT INTO live_cache (id, fetched_at, raw_artist, raw_title, matched_rank, status)
         VALUES (1, ?1, ?2, ?3, ?4, ?5)`,
      ).bind(
        old2000.estimatedStartUtc + 10,
        "The Doors",
        "Touch Me",
        2000,
        "matched",
      ),
    ]);

    const newSchedule = buildSchedule(SAMPLE_SONGS);
    const seedSql = generateSeedSql(newSchedule);
    const statements = seedSql
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && !line.startsWith("--"))
      .map((sql) => env.DB.prepare(sql));

    await env.DB.batch(statements);

    const updated2000 = await env.DB.prepare(
      "SELECT estimated_start_utc FROM songs WHERE rank = 2000",
    ).first<{ estimated_start_utc: number }>();
    const updated1999 = await env.DB.prepare(
      "SELECT estimated_start_utc FROM songs WHERE rank = 1999",
    ).first<{ estimated_start_utc: number }>();
    expect(updated2000?.estimated_start_utc).toBe(
      old2000.estimatedStartUtc + DEFAULT_HOUR_START_OFFSET_SEC,
    );
    expect(updated1999?.estimated_start_utc).toBe(
      old1999.estimatedStartUtc + DEFAULT_HOUR_START_OFFSET_SEC,
    );

    const answerRow = await env.DB.prepare(
      `SELECT submitted_text, is_correct, points_awarded, speed_bonus, submitted_at
       FROM answers WHERE player_id = ?1 AND song_rank = 2000 AND is_demo = 0`,
    )
      .bind("player-reseed")
      .first<{
        submitted_text: string;
        is_correct: number;
        points_awarded: number;
        speed_bonus: number;
        submitted_at: number;
      }>();
    expect(answerRow).toEqual({
      submitted_text: "Saxophone",
      is_correct: 1,
      points_awarded: 4,
      speed_bonus: 1,
      submitted_at: old2000.estimatedStartUtc + 5,
    });

    const viewRows = await env.DB.prepare(
      `SELECT song_rank, first_shown_at FROM question_views
       WHERE player_id = ?1 ORDER BY song_rank DESC`,
    )
      .bind("player-reseed")
      .all<{ song_rank: number; first_shown_at: number }>();
    expect(viewRows.results).toEqual([
      { song_rank: 2000, first_shown_at: old2000.estimatedStartUtc + 2 },
      { song_rank: 1999, first_shown_at: old1999.estimatedStartUtc + 3 },
    ]);

    const cacheRow = await env.DB.prepare(
      "SELECT matched_rank, status FROM live_cache WHERE id = 1",
    ).first<{ matched_rank: number; status: string }>();
    expect(cacheRow).toEqual({ matched_rank: 2000, status: "matched" });
  });

  it("uses indexed plans without temp B-trees for bounds, active song, and upcoming song queries", async () => {
    await seedFullSchedule(env.DB);
    const nowSec = Date.UTC(2026, 11, 24, 23, 7, 0) / 1000;

    const boundsPlan = await env.DB.prepare(
      `EXPLAIN QUERY PLAN SELECT
         (SELECT slot_start_utc FROM songs ORDER BY slot_start_utc ASC LIMIT 1) AS start_utc,
         (SELECT slot_end_utc FROM songs ORDER BY slot_start_utc DESC LIMIT 1) AS end_utc`,
    ).all<{ detail: string }>();
    const boundsDetails = (boundsPlan.results ?? []).map((r) => r.detail).join(" | ");
    expect(boundsDetails).toContain("idx_songs_slot_rank");
    expect(boundsDetails).not.toMatch(/TEMP B-TREE/i);

    const activePlan = await env.DB.prepare(
      `EXPLAIN QUERY PLAN SELECT rank FROM songs
       WHERE estimated_start_utc <= ?1 AND estimated_start_utc >= ?2 AND ?1 < estimated_end_utc
       ORDER BY estimated_start_utc DESC
       LIMIT 1`,
    )
      .bind(nowSec, nowSec - 900)
      .all<{ detail: string }>();
    const activeDetails = (activePlan.results ?? []).map((r) => r.detail).join(" | ");
    expect(activeDetails).toContain("idx_songs_estimated_window");
    expect(activeDetails).not.toMatch(/TEMP B-TREE/i);

    const upcomingPlan = await env.DB.prepare(
      `EXPLAIN QUERY PLAN SELECT rank FROM songs
       WHERE estimated_start_utc >= ?1
       ORDER BY estimated_start_utc ASC
       LIMIT 1`,
    )
      .bind(nowSec)
      .all<{ detail: string }>();
    const upcomingDetails = (upcomingPlan.results ?? []).map((r) => r.detail).join(" | ");
    expect(upcomingDetails).toContain("idx_songs_estimated_window");
    expect(upcomingDetails).not.toMatch(/TEMP B-TREE/i);
  });

  it("reports isDoublePointsDay: true during Dec 31 intermission before midnight CET", async () => {
    await seedSongs(buildSchedule(SAMPLE_SONGS), env.DB);
    const app = createApp();

    // 2026-12-31 12:00:00 CET (11:00:00Z) is between #1999 and #1
    const res = await app.request(
      "/api/current?at=2026-12-31T11:00:00Z",
      undefined,
      env,
      createExecutionContext(),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as CurrentSongResponse;
    expect(body.status).toBe("intermission");
    expect(body.isDoublePointsDay).toBe(true);
  });
});
