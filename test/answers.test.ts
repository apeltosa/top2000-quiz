import { beforeEach, describe, expect, it } from "vitest";
import { createExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import {
  ANSWER_GRACE_PERIOD_SEC,
  DOUBLE_POINTS_END_UTC,
  DOUBLE_POINTS_START_UTC,
} from "../src/shared/constants.ts";
import { buildSchedule } from "../src/shared/schedule-builder.ts";
import type {
  CurrentSongResponse,
  LeaderboardResponse,
  PlayerResponse,
  RawCsvSong,
  SubmitAnswerResponse,
} from "../src/shared/types.ts";
import { createApp } from "../src/worker/app.ts";
import type { AiJudgeBinding } from "../src/worker/services/ai-judge.ts";
import type { AppBindings } from "../src/worker/types.ts";
import { gradeAnswer } from "../src/worker/services/grader.ts";
import { applyTestMigrations, seedSongs } from "./helpers/test-db.ts";

// Real curated trivia rows from the 2026 TOP 2000 CSV (exploration-notes.md)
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
    rank: 1996,
    artist: "Diesel",
    title: "Sausolito Summernight",
    year: 1980,
    dateCet: "2026-12-25",
    timeSlotCet: "00:00-01:00",
    dateEet: "2026-12-25",
    timeSlotEet: "01:00-02:00",
    difficulty: "Hard",
    question:
      'Which country is the rock band Diesel, who had a US Top 40 hit with "Sausolito Summernight", originally from?',
    answer: "The Netherlands",
  },
  {
    rank: 1995,
    artist: "David Bowie",
    title: "Blackstar",
    year: 2015,
    dateCet: "2026-12-25",
    timeSlotCet: "00:00-01:00",
    dateEet: "2026-12-25",
    timeSlotEet: "01:00-02:00",
    difficulty: "Easy",
    question:
      'How many days after the release of the album "Blackstar" did David Bowie pass away in January 2016?',
    answer: "Two days",
  },
  {
    rank: 1994,
    artist: "Donna Summer",
    title: "Last Dance",
    year: 1978,
    dateCet: "2026-12-25",
    timeSlotCet: "00:00-01:00",
    dateEet: "2026-12-25",
    timeSlotEet: "01:00-02:00",
    difficulty: "Medium",
    question:
      'Which major film award did Donna Summer\'s "Last Dance" (from "Thank God It\'s Friday") win?',
    answer: "Academy Award (Oscar) for Best Original Song",
  },
  {
    rank: 1993,
    artist: "Foster The People",
    title: "Pumped Up Kicks",
    year: 2011,
    dateCet: "2026-12-25",
    timeSlotCet: "00:00-01:00",
    dateEet: "2026-12-25",
    timeSlotEet: "01:00-02:00",
    difficulty: "Easy",
    question:
      'Despite its upbeat melody, what dark topic are the lyrics of "Pumped Up Kicks" actually about?',
    answer: "A troubled youth's homicidal thoughts / a school shooting",
  },
  {
    rank: 1992,
    artist: "YUNGBLUD",
    title: "Zombie",
    year: 2025,
    dateCet: "2026-12-25",
    timeSlotCet: "00:00-01:00",
    dateEet: "2026-12-25",
    timeSlotEet: "01:00-02:00",
    difficulty: "Hard",
    question:
      'Which British actress stars in the official music video for YUNGBLUD\'s 2025 ballad "Zombie"?',
    answer: "Florence Pugh",
  },
  {
    rank: 1965,
    artist: "Grace Jones",
    title: "La Vie En Rose",
    year: 1977,
    dateCet: "2026-12-25",
    timeSlotCet: "02:00-03:00",
    dateEet: "2026-12-25",
    timeSlotEet: "03:00-04:00",
    difficulty: "Easy",
    question:
      'Which legendary French singer originally made "La Vie en Rose" famous in 1947?',
    answer: "Édith Piaf",
  },
  {
    rank: 1834,
    artist: "Frank Ocean",
    title: "Pink + White",
    year: 2016,
    dateCet: "2026-12-25",
    timeSlotCet: "12:00-13:00",
    dateEet: "2026-12-25",
    timeSlotEet: "13:00-14:00",
    difficulty: "Hard",
    question:
      'Which famous R&B/pop superstar provides uncredited background vocals on Frank Ocean\'s "Pink + White"?',
    answer: "Beyoncé",
  },
  {
    rank: 1810,
    artist: "Therapy?",
    title: "Diane",
    year: 1995,
    dateCet: "2026-12-25",
    timeSlotCet: "14:00-15:00",
    dateEet: "2026-12-25",
    timeSlotEet: "15:00-16:00",
    difficulty: "Hard",
    question:
      'Which influential American punk rock band originally wrote and recorded "Diane" before Therapy? covered it in 1995?',
    answer: "Hüsker Dü",
  },
  {
    rank: 1615,
    artist: "Yes",
    title: "Close To The Edge (Albumversie)",
    year: 1972,
    dateCet: "2026-12-26",
    timeSlotCet: "05:00-06:00",
    dateEet: "2026-12-26",
    timeSlotEet: "06:00-07:00",
    difficulty: "Hard",
    question:
      'How many total tracks appear on Yes\'s original 1972 studio album "Close To The Edge"?',
    answer: "Three tracks",
  },
  {
    rank: 4,
    artist: "Coldplay",
    title: "Fix You",
    year: 2005,
    dateCet: "2026-12-31",
    timeSlotCet: "23:00-00:00",
    dateEet: "2027-01-01",
    timeSlotEet: "00:00-01:00",
    difficulty: "Easy",
    question: 'On which 2005 Coldplay album does "Fix You" appear?',
    answer: "X&Y",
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

const SCHEDULED_SONGS = buildSchedule(SAMPLE_SONGS);

function songByRank(rank: number) {
  const found = SCHEDULED_SONGS.find((s) => s.rank === rank);
  if (!found) {
    throw new Error(`Missing scheduled song rank ${rank}`);
  }
  return found;
}

function postJson(body: unknown): RequestInit {
  return {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  };
}

async function createTestPlayer(
  app: ReturnType<typeof createApp>,
  displayName = "Quizzer",
): Promise<PlayerResponse> {
  const res = await app.request(
    "/api/players",
    postJson({ displayName }),
    env,
    createExecutionContext(),
  );
  expect(res.status).toBe(201);
  return (await res.json()) as PlayerResponse;
}

describe("POST /api/answers & 1-attempt reveal", () => {
  beforeEach(async () => {
    await applyTestMigrations(env.DB);
    await seedSongs(SCHEDULED_SONGS, env.DB);
  });

  it("grades a correct active answer, awards difficulty points, omits officialAnswer before submit, and reveals on GET /api/current", async () => {
    const song = songByRank(2000); // Medium (2 pts)
    const activeTime = new Date((song.estimatedStartUtc + 30) * 1000);
    const app = createApp({ now: () => activeTime });
    const player = await createTestPlayer(app);

    // Before submitting, GET /api/current with playerId omits officialAnswer and has null attempt
    const beforeRes = await app.request(
      `/api/current?playerId=${player.id}&at=${song.estimatedStartUtc + 30}`,
      undefined,
      env,
      createExecutionContext(),
    );
    expect(beforeRes.status).toBe(200);
    const beforeBody = (await beforeRes.json()) as CurrentSongResponse;
    expect(beforeBody.attempt).toBeNull();
    expect("officialAnswer" in (beforeBody.song ?? {})).toBe(false);
    expect(JSON.stringify(beforeBody)).not.toContain("Saxophone");

    // Submit answer
    const submitRes = await app.request(
      "/api/answers",
      postJson({
        playerId: player.id,
        songRank: 2000,
        answer: "Saxophone (played by Curtis Amy)",
      }),
      env,
      createExecutionContext(),
    );
    expect(submitRes.status).toBe(201);
    const submitted = (await submitRes.json()) as SubmitAnswerResponse;
    expect(submitted).toEqual({
      isCorrect: true,
      pointsAwarded: 2,
      speedBonus: false,
      doublePoints: false,
      officialAnswer: "Saxophone (played by Curtis Amy)",
      matchMethod: "exact",
      submittedAt: song.estimatedStartUtc + 30,
      playerTotals: {
        totalPoints: 2,
        correctCount: 1,
        answeredCount: 1,
        easyCount: 0,
        mediumCount: 1,
        hardCount: 0,
        lastCorrectAt: song.estimatedStartUtc + 30,
      },
    });

    // After submitting, reload/re-poll reveals locked attempt + officialAnswer
    const afterRes = await app.request(
      `/api/current?playerId=${player.id}&at=${song.estimatedStartUtc + 45}`,
      undefined,
      env,
      createExecutionContext(),
    );
    expect(afterRes.status).toBe(200);
    const afterBody = (await afterRes.json()) as CurrentSongResponse;
    expect(afterBody.song?.officialAnswer).toBe(
      "Saxophone (played by Curtis Amy)",
    );
    expect(afterBody.attempt).toEqual({
      submittedText: "Saxophone (played by Curtis Amy)",
      isCorrect: true,
      pointsAwarded: 2,
      speedBonus: false,
      doublePoints: false,
      matchMethod: "exact",
      submittedAt: song.estimatedStartUtc + 30,
    });

    // Another player who has NOT answered still must NOT see officialAnswer
    const otherPlayer = await createTestPlayer(app, "Other");
    const otherRes = await app.request(
      `/api/current?playerId=${otherPlayer.id}&at=${song.estimatedStartUtc + 45}`,
      undefined,
      env,
      createExecutionContext(),
    );
    const otherBody = (await otherRes.json()) as CurrentSongResponse;
    expect(otherBody.attempt).toBeNull();
    expect("officialAnswer" in (otherBody.song ?? {})).toBe(false);
    expect(JSON.stringify(otherBody)).not.toContain("Saxophone");
  });

  it("reveals locked attempt and officialAnswer on live-matched GET /api/current responses", async () => {
    const song = songByRank(2000);
    const activeTime = new Date((song.estimatedStartUtc + 30) * 1000);
    const fetchLiveFeed: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          data: [{ artist: "The Doors", title: "Touch Me" }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );

    const app = createApp({ now: () => activeTime, fetchLiveFeed });
    const player = await createTestPlayer(app, "LivePlayer");

    const beforeRes = await app.request(
      `/api/current?playerId=${player.id}`,
      undefined,
      env,
      createExecutionContext(),
    );
    expect(beforeRes.status).toBe(200);
    const beforeBody = (await beforeRes.json()) as CurrentSongResponse;
    expect(beforeBody.source).toBe("live");
    expect(beforeBody.song?.rank).toBe(2000);
    expect(beforeBody.attempt).toBeNull();
    expect("officialAnswer" in (beforeBody.song ?? {})).toBe(false);

    const submitRes = await app.request(
      "/api/answers",
      postJson({ playerId: player.id, songRank: 2000, answer: "Saxophone" }),
      env,
      createExecutionContext(),
    );
    expect(submitRes.status).toBe(201);
    const submitBody = (await submitRes.json()) as SubmitAnswerResponse;
    expect(submitBody.isCorrect).toBe(true);
    expect(submitBody.speedBonus).toBe(true);
    expect(submitBody.pointsAwarded).toBe(4);

    const afterRes = await app.request(
      `/api/current?playerId=${player.id}`,
      undefined,
      env,
      createExecutionContext(),
    );
    expect(afterRes.status).toBe(200);
    const afterBody = (await afterRes.json()) as CurrentSongResponse;
    expect(afterBody.source).toBe("live");
    expect(afterBody.attempt?.isCorrect).toBe(true);
    expect(afterBody.attempt?.speedBonus).toBe(true);
    expect(afterBody.attempt?.pointsAwarded).toBe(4);
    expect(afterBody.attempt?.matchMethod).toBe("variant");
    expect(afterBody.song?.officialAnswer).toBe(
      "Saxophone (played by Curtis Amy)",
    );
  });

  it("enforces the 15-second grace window and rejects future or expired live submissions", async () => {
    const song = songByRank(2000);
    const playerRes = await createApp({
      now: () => new Date(song.estimatedStartUtc * 1000),
    }).request(
      "/api/players",
      postJson({ displayName: "Timer" }),
      env,
      createExecutionContext(),
    );
    const player = (await playerRes.json()) as PlayerResponse;

    // 1s before start -> rejected 409
    const beforeApp = createApp({
      now: () => new Date((song.estimatedStartUtc - 1) * 1000),
    });
    const tooEarlyRes = await beforeApp.request(
      "/api/answers",
      postJson({ playerId: player.id, songRank: 2000, answer: "Saxophone" }),
      env,
      createExecutionContext(),
    );
    expect(tooEarlyRes.status).toBe(409);

    // 16s after estimated_end_utc -> rejected 409
    const expiredApp = createApp({
      now: () => new Date((song.estimatedEndUtc + 16) * 1000),
    });
    const expiredRes = await expiredApp.request(
      "/api/answers",
      postJson({ playerId: player.id, songRank: 2000, answer: "Saxophone" }),
      env,
      createExecutionContext(),
    );
    expect(expiredRes.status).toBe(409);

    // Exactly 15s after estimated_end_utc -> accepted 201
    const graceApp = createApp({
      now: () => new Date((song.estimatedEndUtc + 15) * 1000),
    });
    const graceRes = await graceApp.request(
      "/api/answers",
      postJson({
        playerId: player.id,
        songRank: 2000,
        answer: "Saxophone (played by Curtis Amy)",
      }),
      env,
      createExecutionContext(),
    );
    expect(graceRes.status).toBe(201);
    const graceBody = (await graceRes.json()) as SubmitAnswerResponse;
    expect(graceBody.isCorrect).toBe(true);
    expect(graceBody.pointsAwarded).toBe(2);
  });

  it("enforces one attempt per player per song and rejects duplicates with 409", async () => {
    const song = songByRank(1999); // Easy (1 pt)
    const app = createApp({
      now: () => new Date((song.estimatedStartUtc + 10) * 1000),
    });
    const player = await createTestPlayer(app, "Once");

    const firstRes = await app.request(
      "/api/answers",
      postJson({ playerId: player.id, songRank: 1999, answer: "Paris" }),
      env,
      createExecutionContext(),
    );
    expect(firstRes.status).toBe(201);
    const first = (await firstRes.json()) as SubmitAnswerResponse;
    expect(first.isCorrect).toBe(false);
    expect(first.pointsAwarded).toBe(0);
    expect(first.matchMethod).toBe("none");
    expect(first.officialAnswer).toBe("Moscow (Red Square)");
    expect(first.playerTotals.totalPoints).toBe(0);
    expect(first.playerTotals.correctCount).toBe(0);
    expect(first.playerTotals.answeredCount).toBe(1);
    expect(first.playerTotals.easyCount).toBe(0);
    expect(first.playerTotals.mediumCount).toBe(0);
    expect(first.playerTotals.hardCount).toBe(0);

    // Second attempt with the right answer must be rejected
    const secondRes = await app.request(
      "/api/answers",
      postJson({
        playerId: player.id,
        songRank: 1999,
        answer: "Moscow (Red Square)",
      }),
      env,
      createExecutionContext(),
    );
    expect(secondRes.status).toBe(409);

    // Original locked wrong attempt remains on GET /api/current
    const currentRes = await app.request(
      `/api/current?playerId=${player.id}&at=${song.estimatedStartUtc + 20}`,
      undefined,
      env,
      createExecutionContext(),
    );
    const current = (await currentRes.json()) as CurrentSongResponse;
    expect(current.attempt?.submittedText).toBe("Paris");
    expect(current.attempt?.isCorrect).toBe(false);
    expect(current.song?.officialAnswer).toBe("Moscow (Red Square)");
  });

  it("validates request body, unknown player, and unknown songRank", async () => {
    const song = songByRank(2000);
    const app = createApp({
      now: () => new Date((song.estimatedStartUtc + 10) * 1000),
    });
    const player = await createTestPlayer(app, "Validator");

    const badPayloads: unknown[] = [
      {},
      null,
      { playerId: "", songRank: 2000, answer: "test" },
      { playerId: player.id, songRank: 0, answer: "test" },
      { playerId: player.id, songRank: 2000.5, answer: "test" },
      { playerId: player.id, songRank: 2000, answer: "   " },
      { playerId: player.id, songRank: 2000, answer: "ok", isDemo: "yes" },
    ];

    for (const payload of badPayloads) {
      const res = await app.request(
        "/api/answers",
        postJson(payload),
        env,
        createExecutionContext(),
      );
      expect(res.status).toBe(400);
    }

    const malformedRes = await app.request(
      "/api/answers",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{bad-json",
      },
      env,
      createExecutionContext(),
    );
    expect(malformedRes.status).toBe(400);

    const missingPlayerRes = await app.request(
      "/api/answers",
      postJson({
        playerId: "00000000-0000-4000-8000-000000000000",
        songRank: 2000,
        answer: "Saxophone",
      }),
      env,
      createExecutionContext(),
    );
    expect(missingPlayerRes.status).toBe(404);

    const missingSongRes = await app.request(
      "/api/answers",
      postJson({
        playerId: player.id,
        songRank: 9999,
        answer: "Saxophone",
      }),
      env,
      createExecutionContext(),
    );
    expect(missingSongRes.status).toBe(404);
  });

  it("rejects oversized answer (>300 chars) and oversized playerId (>64 chars) with 400", async () => {
    const song = songByRank(2000);
    const app = createApp({
      now: () => new Date((song.estimatedStartUtc + 10) * 1000),
    });
    const player = await createTestPlayer(app, "Bounds");

    const longAnswerRes = await app.request(
      "/api/answers",
      postJson({
        playerId: player.id,
        songRank: 2000,
        answer: "a".repeat(301),
      }),
      env,
      createExecutionContext(),
    );
    expect(longAnswerRes.status).toBe(400);

    const longPlayerIdRes = await app.request(
      "/api/answers",
      postJson({
        playerId: "p".repeat(65),
        songRank: 2000,
        answer: "Saxophone",
      }),
      env,
      createExecutionContext(),
    );
    expect(longPlayerIdRes.status).toBe(400);
  });

  it("accepts a live submission when fresh live_cache matches the song even if outside the schedule window", async () => {
    const song2000 = songByRank(2000);
    const song1995 = songByRank(1995);
    // Current time is >60s away from #1995's schedule window
    const nowSec = song2000.estimatedStartUtc + 10;
    expect(Math.abs(nowSec - song1995.estimatedStartUtc)).toBeGreaterThan(60);

    const app = createApp({
      now: () => new Date(nowSec * 1000),
    });
    const player = await createTestPlayer(app, "LiveDrift");

    // Seed fresh live_cache matching #1995 (within LIVE_CACHE_TTL_SEC + ANSWER_GRACE_PERIOD_SEC = 30s)
    await env.DB.prepare(
      `INSERT OR REPLACE INTO live_cache (id, fetched_at, raw_artist, raw_title, matched_rank, status)
       VALUES (1, ?1, ?2, ?3, ?4, 'matched')`,
    )
      .bind(nowSec - 10, song1995.artist, song1995.title, 1995)
      .run();

    const acceptedRes = await app.request(
      "/api/answers",
      postJson({
        playerId: player.id,
        songRank: 1995,
        answer: "Two days",
      }),
      env,
      createExecutionContext(),
    );
    expect(acceptedRes.status).toBe(201);
    const acceptedBody = (await acceptedRes.json()) as SubmitAnswerResponse;
    expect(acceptedBody.isCorrect).toBe(true);
    expect(acceptedBody.pointsAwarded).toBe(1);

    // Stale live_cache (>30s old) must NOT bypass schedule window check
    const stalePlayer = await createTestPlayer(app, "StaleDrift");
    await env.DB.prepare(
      `INSERT OR REPLACE INTO live_cache (id, fetched_at, raw_artist, raw_title, matched_rank, status)
       VALUES (1, ?1, ?2, ?3, ?4, 'matched')`,
    )
      .bind(nowSec - 31, song1995.artist, song1995.title, 1995)
      .run();

    const rejectedRes = await app.request(
      "/api/answers",
      postJson({
        playerId: stalePlayer.id,
        songRank: 1995,
        answer: "Two days",
      }),
      env,
      createExecutionContext(),
    );
    expect(rejectedRes.status).toBe(409);
  });

  it("supports isDemo submissions outside active windows and keeps demo totals isolated from live totals", async () => {
    const song2000 = songByRank(2000); // Medium (2 pts)
    const app = createApp({
      now: () => new Date((song2000.estimatedStartUtc + 10) * 1000),
    });
    const player = await createTestPlayer(app, "DemoTester");

    // Submit demo answer for #1 Queen (far in the future) -> allowed
    const demoRes = await app.request(
      "/api/answers",
      postJson({
        playerId: player.id,
        songRank: 1,
        answer: "A Night at the Opera",
        isDemo: true,
      }),
      env,
      createExecutionContext(),
    );
    expect(demoRes.status).toBe(201);
    const demoBody = (await demoRes.json()) as SubmitAnswerResponse;
    expect(demoBody.isCorrect).toBe(true);
    expect(demoBody.pointsAwarded).toBe(1);
    expect(demoBody.playerTotals.totalPoints).toBe(1);
    expect(demoBody.playerTotals.answeredCount).toBe(1);
    expect(demoBody.playerTotals.easyCount).toBe(1);

    // Live submission for #2000 should NOT include demo points or demo answeredCount
    const liveRes = await app.request(
      "/api/answers",
      postJson({
        playerId: player.id,
        songRank: 2000,
        answer: "Saxophone (played by Curtis Amy)",
      }),
      env,
      createExecutionContext(),
    );
    expect(liveRes.status).toBe(201);
    const liveBody = (await liveRes.json()) as SubmitAnswerResponse;
    expect(liveBody.pointsAwarded).toBe(2);
    expect(liveBody.playerTotals.totalPoints).toBe(2);
    expect(liveBody.playerTotals.answeredCount).toBe(1);
    expect(liveBody.playerTotals.mediumCount).toBe(1);
    expect(liveBody.playerTotals.easyCount).toBe(0);

    // Demo attempt for #2000 does NOT conflict with live attempt for #2000
    const demoSameRankRes = await app.request(
      "/api/answers",
      postJson({
        playerId: player.id,
        songRank: 2000,
        answer: "Saxophone (played by Curtis Amy)",
        isDemo: true,
      }),
      env,
      createExecutionContext(),
    );
    expect(demoSameRankRes.status).toBe(201);
    const demoSameRankBody = (await demoSameRankRes.json()) as SubmitAnswerResponse;
    expect(demoSameRankBody.playerTotals.totalPoints).toBe(3);
    expect(demoSameRankBody.playerTotals.answeredCount).toBe(2);

    // Wrong demo answer increments demo answeredCount without incrementing points, correctCount, or difficulty counts
    const demoWrongRes = await app.request(
      "/api/answers",
      postJson({
        playerId: player.id,
        songRank: 4,
        answer: "Parachutes",
        isDemo: true,
      }),
      env,
      createExecutionContext(),
    );
    expect(demoWrongRes.status).toBe(201);
    const demoWrongBody = (await demoWrongRes.json()) as SubmitAnswerResponse;
    expect(demoWrongBody.isCorrect).toBe(false);
    expect(demoWrongBody.playerTotals).toEqual({
      totalPoints: 3,
      correctCount: 2,
      answeredCount: 3,
      easyCount: 1,
      mediumCount: 1,
      hardCount: 0,
      lastCorrectAt: song2000.estimatedStartUtc + 10,
    });
  });

  it("grades real 2026 CSV trivia samples end-to-end through POST /api/answers", async () => {
    const app = createApp({
      now: () => new Date(songByRank(2000).estimatedStartUtc * 1000),
    });

    const cases: Array<{
      songRank: number;
      submitted: string;
      expectedCorrect: boolean;
      expectedMethod: SubmitAnswerResponse["matchMethod"];
    }> = [
      // Parenthetical extraction (medium, 2 pts)
      {
        songRank: 2000,
        submitted: "saxophone",
        expectedCorrect: true,
        expectedMethod: "variant",
      },
      {
        songRank: 2000,
        submitted: "Curtis Amy",
        expectedCorrect: true,
        expectedMethod: "variant",
      },
      {
        songRank: 2000,
        submitted: "Guitar",
        expectedCorrect: false,
        expectedMethod: "none",
      },
      // Parenthetical + fuzzy typo (easy, 1 pt)
      {
        songRank: 1999,
        submitted: "Red Square",
        expectedCorrect: true,
        expectedMethod: "variant",
      },
      {
        songRank: 1999,
        submitted: "Mosocw",
        expectedCorrect: true,
        expectedMethod: "fuzzy",
      },
      {
        songRank: 1999,
        submitted: "m",
        expectedCorrect: false,
        expectedMethod: "none",
      },
      // Leading article stripping (hard, 3 pts)
      {
        songRank: 1996,
        submitted: "Netherlands",
        expectedCorrect: true,
        expectedMethod: "exact",
      },
      {
        songRank: 1996,
        submitted: "Belgium",
        expectedCorrect: false,
        expectedMethod: "none",
      },
      // Number-word equivalents (easy, 1 pt)
      {
        songRank: 1995,
        submitted: "2 days",
        expectedCorrect: true,
        expectedMethod: "exact",
      },
      {
        songRank: 1995,
        submitted: "2",
        expectedCorrect: true,
        expectedMethod: "variant",
      },
      {
        songRank: 1995,
        submitted: "two",
        expectedCorrect: true,
        expectedMethod: "variant",
      },
      {
        songRank: 1995,
        submitted: "days",
        expectedCorrect: false,
        expectedMethod: "none",
      },
      {
        songRank: 1995,
        submitted: "3",
        expectedCorrect: false,
        expectedMethod: "none",
      },
      // Multi-part parenthetical (medium, 2 pts)
      {
        songRank: 1994,
        submitted: "Oscar",
        expectedCorrect: true,
        expectedMethod: "variant",
      },
      {
        songRank: 1994,
        submitted: "Academy Award",
        expectedCorrect: true,
        expectedMethod: "variant",
      },
      {
        songRank: 1994,
        submitted: "Grammy",
        expectedCorrect: false,
        expectedMethod: "none",
      },
      // Slash-delimited variants (easy, 1 pt)
      {
        songRank: 1993,
        submitted: "school shooting",
        expectedCorrect: true,
        expectedMethod: "variant",
      },
      // Partial surname match (hard, 3 pts) & reject wrong full name
      {
        songRank: 1992,
        submitted: "Pugh",
        expectedCorrect: true,
        expectedMethod: "partial",
      },
      {
        songRank: 1992,
        submitted: "John Pugh",
        expectedCorrect: false,
        expectedMethod: "none",
      },
      // Diacritics stripping
      {
        songRank: 1965,
        submitted: "Edith Piaf",
        expectedCorrect: true,
        expectedMethod: "exact",
      },
      {
        songRank: 1834,
        submitted: "Beyonce",
        expectedCorrect: true,
        expectedMethod: "exact",
      },
      {
        songRank: 1810,
        submitted: "Husker Du",
        expectedCorrect: true,
        expectedMethod: "exact",
      },
      // Number + unit on Hard (3 pts)
      {
        songRank: 1615,
        submitted: "3",
        expectedCorrect: true,
        expectedMethod: "variant",
      },
      {
        songRank: 1615,
        submitted: "tracks",
        expectedCorrect: false,
        expectedMethod: "none",
      },
      // Punctuation / ampersand normalization
      {
        songRank: 4,
        submitted: "X and Y",
        expectedCorrect: true,
        expectedMethod: "exact",
      },
      // Leading article "A "
      {
        songRank: 1,
        submitted: "Night at the Opera",
        expectedCorrect: true,
        expectedMethod: "exact",
      },
      {
        songRank: 1,
        submitted: "A Day at the Races",
        expectedCorrect: false,
        expectedMethod: "none",
      },
    ];

    for (let i = 0; i < cases.length; i += 1) {
      const tc = cases[i]!;
      const player = await createTestPlayer(app, `Grader-${i}`);
      const res = await app.request(
        "/api/answers",
        postJson({
          playerId: player.id,
          songRank: tc.songRank,
          answer: tc.submitted,
          isDemo: true,
        }),
        env,
        createExecutionContext(),
      );
      expect(res.status).toBe(201);
      const body = (await res.json()) as SubmitAnswerResponse;
      expect(
        {
          songRank: tc.songRank,
          submitted: tc.submitted,
          isCorrect: body.isCorrect,
          matchMethod: body.matchMethod,
        },
        `Case #${i}: rank=${tc.songRank} submitted="${tc.submitted}"`,
      ).toEqual({
        songRank: tc.songRank,
        submitted: tc.submitted,
        isCorrect: tc.expectedCorrect,
        matchMethod: tc.expectedMethod,
      });

      const song = songByRank(tc.songRank);
      expect(body.pointsAwarded).toBe(tc.expectedCorrect ? song.points : 0);
    }
  });
});

describe("Live-mode 15-second speed bonus", () => {
  beforeEach(async () => {
    await applyTestMigrations(env.DB);
    await env.DB.batch([
      env.DB.prepare("DELETE FROM question_views"),
      env.DB.prepare("DELETE FROM answers"),
      env.DB.prepare("DELETE FROM players"),
      env.DB.prepare("DELETE FROM live_cache"),
      env.DB.prepare("DELETE FROM song_translations"),
      env.DB.prepare("DELETE FROM songs"),
    ]);
    await seedSongs(SCHEDULED_SONGS, env.DB);
  });

  function noLiveFeedFetch(): typeof fetch {
    return async () =>
      new Response(JSON.stringify({ data: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
  }

  it("awards 2x points at 0s and 15s inclusive boundaries across Easy(2)/Medium(4)/Hard(6) and reverts to base points at 16s", async () => {
    const easy = songByRank(1999); // Easy = 1 -> 2
    const medium = songByRank(2000); // Medium = 2 -> 4
    const hard = songByRank(1996); // Hard = 3 -> 6

    const cases = [
      { name: "EasyAt0s", song: easy, answer: "Moscow (Red Square)", elapsed: 0, expectBonus: true, expectPts: 2 },
      { name: "EasyAt15s", song: easy, answer: "Moscow (Red Square)", elapsed: 15, expectBonus: true, expectPts: 2 },
      { name: "EasyAt16s", song: easy, answer: "Moscow (Red Square)", elapsed: 16, expectBonus: false, expectPts: 1 },
      { name: "MediumAt0s", song: medium, answer: "Saxophone", elapsed: 0, expectBonus: true, expectPts: 4 },
      { name: "MediumAt15s", song: medium, answer: "Saxophone", elapsed: 15, expectBonus: true, expectPts: 4 },
      { name: "MediumAt16s", song: medium, answer: "Saxophone", elapsed: 16, expectBonus: false, expectPts: 2 },
      { name: "HardAt0s", song: hard, answer: "The Netherlands", elapsed: 0, expectBonus: true, expectPts: 6 },
      { name: "HardAt15s", song: hard, answer: "The Netherlands", elapsed: 15, expectBonus: true, expectPts: 6 },
      { name: "HardAt16s", song: hard, answer: "The Netherlands", elapsed: 16, expectBonus: false, expectPts: 3 },
    ];

    for (const tc of cases) {
      let nowSec = tc.song.estimatedStartUtc + 5;
      const app = createApp({
        now: () => new Date(nowSec * 1000),
        fetchLiveFeed: noLiveFeedFetch(),
      });
      const player = await createTestPlayer(app, tc.name);

      const viewRes = await app.request(
        `/api/current?playerId=${player.id}`,
        undefined,
        env,
        createExecutionContext(),
      );
      expect(viewRes.status, tc.name).toBe(200);
      const viewBody = (await viewRes.json()) as CurrentSongResponse;
      expect(viewBody.questionShownAt, tc.name).toBe(nowSec);

      nowSec += tc.elapsed;
      const submitRes = await app.request(
        "/api/answers",
        postJson({
          playerId: player.id,
          songRank: tc.song.rank,
          answer: tc.answer,
        }),
        env,
        createExecutionContext(),
      );
      expect(submitRes.status, tc.name).toBe(201);
      const submitBody = (await submitRes.json()) as SubmitAnswerResponse;
      expect(submitBody.isCorrect, tc.name).toBe(true);
      expect(submitBody.speedBonus, tc.name).toBe(tc.expectBonus);
      expect(submitBody.pointsAwarded, tc.name).toBe(tc.expectPts);
      expect(submitBody.playerTotals.totalPoints, tc.name).toBe(tc.expectPts);

      // Verify reload persistence on GET /api/current
      const reloadRes = await app.request(
        `/api/current?playerId=${player.id}&at=${nowSec + 5}`,
        undefined,
        env,
        createExecutionContext(),
      );
      const reloadBody = (await reloadRes.json()) as CurrentSongResponse;
      expect(reloadBody.attempt?.speedBonus, tc.name).toBe(tc.expectBonus);
      expect(reloadBody.attempt?.pointsAwarded, tc.name).toBe(tc.expectPts);
    }
  });

  it("does not award speed bonus for wrong answers within 15s, missing views, or demo submissions", async () => {
    const medium = songByRank(2000);
    const nowSec = medium.estimatedStartUtc + 5;
    const app = createApp({
      now: () => new Date(nowSec * 1000),
      fetchLiveFeed: noLiveFeedFetch(),
    });

    // Wrong answer within 15s
    const wrongPlayer = await createTestPlayer(app, "WrongFast");
    await app.request(
      `/api/current?playerId=${wrongPlayer.id}`,
      undefined,
      env,
      createExecutionContext(),
    );
    const wrongRes = await app.request(
      "/api/answers",
      postJson({
        playerId: wrongPlayer.id,
        songRank: medium.rank,
        answer: "Drums",
      }),
      env,
      createExecutionContext(),
    );
    const wrongBody = (await wrongRes.json()) as SubmitAnswerResponse;
    expect(wrongBody.isCorrect).toBe(false);
    expect(wrongBody.speedBonus).toBe(false);
    expect(wrongBody.pointsAwarded).toBe(0);

    // Missing view (no prior live/schedule poll without ?at=)
    const noViewPlayer = await createTestPlayer(app, "NoView");
    const noViewRes = await app.request(
      "/api/answers",
      postJson({
        playerId: noViewPlayer.id,
        songRank: medium.rank,
        answer: "Saxophone",
      }),
      env,
      createExecutionContext(),
    );
    const noViewBody = (await noViewRes.json()) as SubmitAnswerResponse;
    expect(noViewBody.isCorrect).toBe(true);
    expect(noViewBody.speedBonus).toBe(false);
    expect(noViewBody.pointsAwarded).toBe(2);

    // Negative elapsed time (submittedAt < first_shown_at) does not award speed bonus
    const negPlayer = await createTestPlayer(app, "ClockSkew");
    await app.request(
      `/api/current?playerId=${negPlayer.id}`,
      undefined,
      env,
      createExecutionContext(),
    );
    const skewApp = createApp({
      now: () => new Date((nowSec - 1) * 1000),
      fetchLiveFeed: noLiveFeedFetch(),
    });
    const negRes = await skewApp.request(
      "/api/answers",
      postJson({
        playerId: negPlayer.id,
        songRank: medium.rank,
        answer: "Saxophone",
      }),
      env,
      createExecutionContext(),
    );
    expect(negRes.status).toBe(201);
    const negBody = (await negRes.json()) as SubmitAnswerResponse;
    expect(negBody.isCorrect).toBe(true);
    expect(negBody.speedBonus).toBe(false);
    expect(negBody.pointsAwarded).toBe(2);

    // Demo submission never gets speed bonus even if live view exists
    const demoPlayer = await createTestPlayer(app, "DemoNoBonus");
    const liveViewRes = await app.request(
      `/api/current?playerId=${demoPlayer.id}`,
      undefined,
      env,
      createExecutionContext(),
    );
    expect(((await liveViewRes.json()) as CurrentSongResponse).questionShownAt).toBe(nowSec);
    const demoSubmitRes = await app.request(
      "/api/answers",
      postJson({
        playerId: demoPlayer.id,
        songRank: medium.rank,
        answer: "Saxophone",
        isDemo: true,
      }),
      env,
      createExecutionContext(),
    );
    const demoSubmitBody = (await demoSubmitRes.json()) as SubmitAnswerResponse;
    expect(demoSubmitBody.isCorrect).toBe(true);
    expect(demoSubmitBody.speedBonus).toBe(false);
    expect(demoSubmitBody.pointsAwarded).toBe(2);
  });

  it("awards 2x speed bonus for Dutch translation matches and Workers AI judge matches within 15s, and rolls totals into leaderboard without inflating E/M/H counts", async () => {
    const easy = songByRank(1999); // Easy = 1 -> 2
    const hard = songByRank(1996); // Hard = 3 -> 6

    // Seed Dutch translation for #1999
    await env.DB.prepare(
      `INSERT OR REPLACE INTO song_translations (song_rank, lang, question, answer, translated_at)
       VALUES (?1, 'nl', ?2, ?3, 0)`,
    )
      .bind(
        1999,
        "In welke Russische stad speelt het verhaal van Nathalie zich af?",
        "Moskou",
      )
      .run();

    let nowSec = easy.estimatedStartUtc + 2;
    const ai: AiJudgeBinding = {
      run: async () => ({ response: '{"correct": true}' }),
    };
    const bindings: AppBindings = {
      DB: env.DB,
      ASSETS: env.ASSETS,
      NPO_LIVE_FEED_URL: env.NPO_LIVE_FEED_URL,
      AI: ai,
    };

    const app = createApp({
      now: () => new Date(nowSec * 1000),
      fetchLiveFeed: noLiveFeedFetch(),
    });
    const player = await createTestPlayer(app, "PolyglotFast");

    // 1. Poll #1999 (Easy) and answer in Dutch within 10s -> 2 pts
    await app.request(
      `/api/current?playerId=${player.id}&lang=nl`,
      undefined,
      bindings,
      createExecutionContext(),
    );
    nowSec += 10;
    const nlRes = await app.request(
      "/api/answers",
      postJson({
        playerId: player.id,
        songRank: 1999,
        answer: "Moskou",
        lang: "nl",
      }),
      bindings,
      createExecutionContext(),
    );
    expect(nlRes.status).toBe(201);
    const nlBody = (await nlRes.json()) as SubmitAnswerResponse;
    expect(nlBody.isCorrect).toBe(true);
    expect(nlBody.speedBonus).toBe(true);
    expect(nlBody.pointsAwarded).toBe(2);
    expect(nlBody.officialAnswer).toBe("Moskou");

    // 2. Poll #1996 (Hard) and answer via AI judge within 5s -> 6 pts
    nowSec = hard.estimatedStartUtc + 3;
    await app.request(
      `/api/current?playerId=${player.id}`,
      undefined,
      bindings,
      createExecutionContext(),
    );
    nowSec += 5;
    const aiRes = await app.request(
      "/api/answers",
      postJson({
        playerId: player.id,
        songRank: 1996,
        answer: "They come from Holland in Europe",
      }),
      bindings,
      createExecutionContext(),
    );
    expect(aiRes.status).toBe(201);
    const aiBody = (await aiRes.json()) as SubmitAnswerResponse;
    expect(aiBody.isCorrect).toBe(true);
    expect(aiBody.matchMethod).toBe("ai");
    expect(aiBody.speedBonus).toBe(true);
    expect(aiBody.pointsAwarded).toBe(6);

    // Total points = 2 + 6 = 8, while E=1, M=0, H=1, correctCount=2, answeredCount=2
    expect(aiBody.playerTotals).toEqual({
      totalPoints: 8,
      correctCount: 2,
      answeredCount: 2,
      easyCount: 1,
      mediumCount: 0,
      hardCount: 1,
      lastCorrectAt: nowSec,
    });

    const lbRes = await app.request(
      "/api/leaderboard",
      undefined,
      bindings,
      createExecutionContext(),
    );
    expect(lbRes.status).toBe(200);
    const lbBody = (await lbRes.json()) as LeaderboardResponse;
    const entry = lbBody.players.find((p) => p.playerId === player.id);
    expect(entry).toMatchObject({
      totalPoints: 8,
      correctCount: 2,
      answeredCount: 2,
      easyCount: 1,
      mediumCount: 0,
      hardCount: 1,
    });
  });
});

describe("gradeAnswer edge cases (2026 CSV)", () => {
  const cases: Array<{
    official: string;
    submitted: string;
    isCorrect: boolean;
    matchMethod: SubmitAnswerResponse["matchMethod"];
  }> = [
    // Explicit diacritic folding beyond NFD
    { official: "BLØF", submitted: "BLOF", isCorrect: true, matchMethod: "exact" },
    { official: "Straße", submitted: "strasse", isCorrect: true, matchMethod: "exact" },
    { official: "Communiqué", submitted: "Communique", isCorrect: true, matchMethod: "exact" },
    { official: "Frédérik Mey", submitted: "Frederik Mey", isCorrect: true, matchMethod: "exact" },
    // Complex parentheticals + slash alternatives
    {
      official: "The British Army (Life Guards / Household Cavalry)",
      submitted: "British Army",
      isCorrect: true,
      matchMethod: "variant",
    },
    {
      official: "The British Army (Life Guards / Household Cavalry)",
      submitted: "Army",
      isCorrect: true,
      matchMethod: "partial",
    },
    {
      official: "The British Army (Life Guards / Household Cavalry)",
      submitted: "Life Guards",
      isCorrect: true,
      matchMethod: "variant",
    },
    {
      official: "The British Army (Life Guards / Household Cavalry)",
      submitted: "Royal Navy",
      isCorrect: false,
      matchMethod: "none",
    },
    {
      official: "Elvis Presley (or Brenda Lee / Gwen McCrae)",
      submitted: "Brenda Lee",
      isCorrect: true,
      matchMethod: "variant",
    },
    {
      official: "Elvis Presley (or Brenda Lee / Gwen McCrae)",
      submitted: "Presley",
      isCorrect: true,
      matchMethod: "partial",
    },
    {
      official: "North Brabant ('s-Hertogenbosch)",
      submitted: "s-Hertogenbosch",
      isCorrect: true,
      matchMethod: "variant",
    },
    {
      official: "The Hague (Den Haag)",
      submitted: "Den Haag",
      isCorrect: true,
      matchMethod: "variant",
    },
    {
      official: "Human / Person",
      submitted: "Person",
      isCorrect: true,
      matchMethod: "variant",
    },
    {
      official: 'A car (inspired by a race car named "Panama Express")',
      submitted: "car",
      isCorrect: true,
      matchMethod: "variant",
    },
    {
      official: 'A car (inspired by a race car named "Panama Express")',
      submitted: "Panama Express",
      isCorrect: true,
      matchMethod: "variant",
    },
    {
      official: 'A car (inspired by a race car named "Panama Express")',
      submitted: "country",
      isCorrect: false,
      matchMethod: "none",
    },
    {
      official: "Competitive runner (track and field / steeplechase athlete)",
      submitted: "runner",
      isCorrect: true,
      matchMethod: "partial",
    },
    {
      official: '"Ritmo de la Noche" (by The Sacados / Mystic)',
      submitted: "Ritmo de la Noche",
      isCorrect: true,
      matchMethod: "variant",
    },
    // Number words + units + ampersands
    {
      official: "One Direction",
      submitted: "1 Direction",
      isCorrect: true,
      matchMethod: "exact",
    },
    {
      official: "Five Grammys",
      submitted: "5",
      isCorrect: true,
      matchMethod: "variant",
    },
    {
      official: "Five Grammys",
      submitted: "grammys",
      isCorrect: false,
      matchMethod: "none",
    },
    {
      official: "Pressure Makes Diamonds 1 & 2",
      submitted: "pressure makes diamonds 1 and 2",
      isCorrect: true,
      matchMethod: "exact",
    },
    // First-name & surname partials & wrong answers
    { official: "Florence Pugh", submitted: "Florence", isCorrect: true, matchMethod: "partial" },
    { official: "Marvin Gaye", submitted: "Gaye", isCorrect: true, matchMethod: "partial" },
    { official: "Marvin Gaye", submitted: "Marvin", isCorrect: true, matchMethod: "partial" },
    { official: "David Bowie", submitted: "Bowie", isCorrect: true, matchMethod: "partial" },
    { official: "Carole King", submitted: "King", isCorrect: true, matchMethod: "partial" },
    { official: "Carole King", submitted: "Carole", isCorrect: true, matchMethod: "partial" },
    { official: "Carole King", submitted: "Beatles", isCorrect: false, matchMethod: "none" },
    // Generic words must NOT partial-match
    { official: "Best Song Ever", submitted: "best", isCorrect: false, matchMethod: "none" },
    { official: "Played Live Band", submitted: "played", isCorrect: false, matchMethod: "none" },
    { official: "Rock Band", submitted: "band", isCorrect: false, matchMethod: "none" },
    { official: "Young Woman", submitted: "woman", isCorrect: false, matchMethod: "none" },
    { official: "Two Days", submitted: "days", isCorrect: false, matchMethod: "none" },
    // Phonetic ph <-> f matching in fuzzy step
    {
      official: "Saxophone (played by Curtis Amy)",
      submitted: "Saxofone",
      isCorrect: true,
      matchMethod: "fuzzy",
    },
    {
      official: "Saxophone (played by Curtis Amy)",
      submitted: "saxofon",
      isCorrect: true,
      matchMethod: "fuzzy",
    },
    {
      official: "Saxophone (played by Curtis Amy)",
      submitted: "Trumpet",
      isCorrect: false,
      matchMethod: "none",
    },
    {
      official: "Saxophone (played by Curtis Amy)",
      submitted: "Piano",
      isCorrect: false,
      matchMethod: "none",
    },
    // Oversized strings fail safely instead of crashing
    { official: "Moscow", submitted: "x".repeat(400), isCorrect: false, matchMethod: "none" },
    // Short garbage rejected
    { official: "Moscow (Red Square)", submitted: "a", isCorrect: false, matchMethod: "none" },
    { official: "X&Y", submitted: "x", isCorrect: false, matchMethod: "none" },
  ];

  it("handles real CSV formatting quirks without false positives", () => {
    for (const tc of cases) {
      expect(
        { official: tc.official, submitted: tc.submitted, ...gradeAnswer(tc.submitted, tc.official) },
        `"${tc.submitted}" vs "${tc.official}"`,
      ).toEqual({
        official: tc.official,
        submitted: tc.submitted,
        isCorrect: tc.isCorrect,
        matchMethod: tc.matchMethod,
      });
    }
  });
});

describe("Final day double points (Dec 31 CET)", () => {
  const noLiveFeedFetch = (): typeof fetch => async () =>
    new Response(JSON.stringify({ data: [] }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });

  const FINAL_DAY_SONGS: RawCsvSong[] = [
    {
      rank: 254,
      artist: "Green Day",
      title: "Boulevard Of Broken Dreams",
      year: 2004,
      dateCet: "2026-12-30",
      timeSlotCet: "23:00-00:00",
      dateEet: "2026-12-31",
      timeSlotEet: "00:00-01:00",
      difficulty: "Easy",
      question: "Boundary pre-Dec 31 song?",
      answer: "American Idiot",
    },
    {
      rank: 242,
      artist: "ABBA",
      title: "Lay All Your Love On Me",
      year: 1980,
      dateCet: "2026-12-31",
      timeSlotCet: "00:00-01:00",
      dateEet: "2026-12-31",
      timeSlotEet: "01:00-02:00",
      difficulty: "Easy",
      question: "Dec 31 Easy?",
      answer: "Super Trouper",
    },
    {
      rank: 241,
      artist: "Leonard Cohen",
      title: "Hallelujah",
      year: 1984,
      dateCet: "2026-12-31",
      timeSlotCet: "00:00-01:00",
      dateEet: "2026-12-31",
      timeSlotEet: "01:00-02:00",
      difficulty: "Medium",
      question: "Dec 31 Medium?",
      answer: "Various Positions",
    },
    {
      rank: 240,
      artist: "Marillion",
      title: "Kayleigh",
      year: 1985,
      dateCet: "2026-12-31",
      timeSlotCet: "00:00-01:00",
      dateEet: "2026-12-31",
      timeSlotEet: "01:00-02:00",
      difficulty: "Hard",
      question: "Dec 31 Hard?",
      answer: "Misplaced Childhood",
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
      question: "Queen album?",
      answer: "A Night at the Opera",
    },
  ];

  const FINAL_SCHEDULED = buildSchedule([
    ...SAMPLE_SONGS.filter((s) => s.rank !== 1),
    ...FINAL_DAY_SONGS,
  ]);

  function finalSong(rank: number) {
    const found = FINAL_SCHEDULED.find((s) => s.rank === rank);
    if (!found) {
      throw new Error(`Missing final song rank ${rank}`);
    }
    return found;
  }

  beforeEach(async () => {
    await applyTestMigrations(env.DB);
    await env.DB.batch([
      env.DB.prepare("DELETE FROM question_views"),
      env.DB.prepare("DELETE FROM answers"),
      env.DB.prepare("DELETE FROM players"),
      env.DB.prepare("DELETE FROM live_cache"),
      env.DB.prepare("DELETE FROM songs"),
    ]);
    await seedSongs(FINAL_SCHEDULED, env.DB);
  });

  it("enforces exact CET midnight boundaries (2026-12-30 23:59:59 CET vs 2026-12-31 00:00:00 CET)", async () => {
    // 23:59:59 CET -> NOT double points day (1×)
    const beforeNow = DOUBLE_POINTS_START_UTC - 1;
    const beforeApp = createApp({
      now: () => new Date(beforeNow * 1000),
      fetchLiveFeed: noLiveFeedFetch(),
    });
    const player1 = await createTestPlayer(beforeApp, "BeforeMidnight");
    await env.DB.prepare(
      `INSERT OR REPLACE INTO live_cache (id, fetched_at, raw_artist, raw_title, matched_rank, status)
       VALUES (1, ?1, 'Green Day', 'Boulevard Of Broken Dreams', 254, 'matched')`,
    )
      .bind(beforeNow)
      .run();

    const beforeRes = await beforeApp.request(
      "/api/answers",
      postJson({ playerId: player1.id, songRank: 254, answer: "American Idiot" }),
      env,
      createExecutionContext(),
    );
    expect(beforeRes.status).toBe(201);
    const beforeBody = (await beforeRes.json()) as SubmitAnswerResponse;
    expect(beforeBody.isCorrect).toBe(true);
    expect(beforeBody.doublePoints).toBe(false);
    expect(beforeBody.speedBonus).toBe(false);
    expect(beforeBody.pointsAwarded).toBe(1);

    // 00:00:00 CET -> IS double points day (2×)
    const startNow = DOUBLE_POINTS_START_UTC;
    const startApp = createApp({
      now: () => new Date(startNow * 1000),
      fetchLiveFeed: noLiveFeedFetch(),
    });
    const player2 = await createTestPlayer(startApp, "AtMidnight");
    await env.DB.prepare(
      `INSERT OR REPLACE INTO live_cache (id, fetched_at, raw_artist, raw_title, matched_rank, status)
       VALUES (1, ?1, 'ABBA', 'Lay All Your Love On Me', 242, 'matched')`,
    )
      .bind(startNow)
      .run();

    const startRes = await startApp.request(
      "/api/answers",
      postJson({ playerId: player2.id, songRank: 242, answer: "Super Trouper" }),
      env,
      createExecutionContext(),
    );
    expect(startRes.status).toBe(201);
    const startBody = (await startRes.json()) as SubmitAnswerResponse;
    expect(startBody.isCorrect).toBe(true);
    expect(startBody.doublePoints).toBe(true);
    expect(startBody.speedBonus).toBe(false);
    expect(startBody.pointsAwarded).toBe(2);
  });

  it("awards 2× base points (2/4/6) without speed bonus and 4× (4/8/12) with speed bonus on Dec 31, and infers doublePoints on read", async () => {
    const easy = finalSong(242);
    const medium = finalSong(241);
    const hard = finalSong(240);

    let nowSec = easy.estimatedStartUtc + 5;
    const app = createApp({
      now: () => new Date(nowSec * 1000),
      fetchLiveFeed: noLiveFeedFetch(),
    });

    const slowPlayer = await createTestPlayer(app, "SteadyPlayer");
    const fastPlayer = await createTestPlayer(app, "SpeedyPlayer");

    // Slow player answers without question_views -> 2 / 4 / 6
    const cases: Array<{ song: typeof easy; answer: string; slowPts: number; fastPts: number }> = [
      { song: easy, answer: "Super Trouper", slowPts: 2, fastPts: 4 },
      { song: medium, answer: "Various Positions", slowPts: 4, fastPts: 8 },
      { song: hard, answer: "Misplaced Childhood", slowPts: 6, fastPts: 12 },
    ];

    let slowTotal = 0;
    let fastTotal = 0;

    for (const tc of cases) {
      nowSec = tc.song.estimatedStartUtc + 5;

      const slowRes = await app.request(
        "/api/answers",
        postJson({ playerId: slowPlayer.id, songRank: tc.song.rank, answer: tc.answer }),
        env,
        createExecutionContext(),
      );
      expect(slowRes.status).toBe(201);
      const slowBody = (await slowRes.json()) as SubmitAnswerResponse;
      expect(slowBody.doublePoints).toBe(true);
      expect(slowBody.speedBonus).toBe(false);
      expect(slowBody.pointsAwarded).toBe(tc.slowPts);
      slowTotal += tc.slowPts;

      // Fast player views first, answers 6s later -> speedBonus + doublePoints (4×)
      await app.request(
        `/api/current?playerId=${fastPlayer.id}`,
        undefined,
        env,
        createExecutionContext(),
      );
      nowSec += 6;
      const fastRes = await app.request(
        "/api/answers",
        postJson({ playerId: fastPlayer.id, songRank: tc.song.rank, answer: tc.answer }),
        env,
        createExecutionContext(),
      );
      expect(fastRes.status).toBe(201);
      const fastBody = (await fastRes.json()) as SubmitAnswerResponse;
      expect(fastBody.doublePoints).toBe(true);
      expect(fastBody.speedBonus).toBe(true);
      expect(fastBody.pointsAwarded).toBe(tc.fastPts);
      fastTotal += tc.fastPts;

      // Verify GET /api/current infers doublePoints: true losslessly
      const verifySlow = await app.request(
        `/api/current?playerId=${slowPlayer.id}&at=${tc.song.estimatedStartUtc + 20}`,
        undefined,
        env,
        createExecutionContext(),
      );
      const verifySlowBody = (await verifySlow.json()) as CurrentSongResponse;
      expect(verifySlowBody.isDoublePointsDay).toBe(true);
      expect(verifySlowBody.attempt?.doublePoints).toBe(true);
      expect(verifySlowBody.attempt?.speedBonus).toBe(false);
      expect(verifySlowBody.attempt?.pointsAwarded).toBe(tc.slowPts);

      const verifyFast = await app.request(
        `/api/current?playerId=${fastPlayer.id}&at=${tc.song.estimatedStartUtc + 20}`,
        undefined,
        env,
        createExecutionContext(),
      );
      const verifyFastBody = (await verifyFast.json()) as CurrentSongResponse;
      expect(verifyFastBody.attempt?.doublePoints).toBe(true);
      expect(verifyFastBody.attempt?.speedBonus).toBe(true);
      expect(verifyFastBody.attempt?.pointsAwarded).toBe(tc.fastPts);
    }

    expect(slowTotal).toBe(12);
    expect(fastTotal).toBe(24);

    // Wrong answer on Dec 31 -> 0 pts, doublePoints false, speedBonus false
    const wrongPlayer = await createTestPlayer(app, "WrongFinal");
    const wrongRes = await app.request(
      "/api/answers",
      postJson({ playerId: wrongPlayer.id, songRank: hard.rank, answer: "Nope" }),
      env,
      createExecutionContext(),
    );
    expect(wrongRes.status).toBe(201);
    const wrongBody = (await wrongRes.json()) as SubmitAnswerResponse;
    expect(wrongBody.isCorrect).toBe(false);
    expect(wrongBody.pointsAwarded).toBe(0);
    expect(wrongBody.doublePoints).toBe(false);
    expect(wrongBody.speedBonus).toBe(false);

    // Leaderboard reflects 24 and 12 totals
    const lbRes = await app.request(
      "/api/leaderboard",
      undefined,
      env,
      createExecutionContext(),
    );
    const lbBody = (await lbRes.json()) as LeaderboardResponse;
    expect(lbBody.players.map((p) => [p.displayName, p.totalPoints])).toEqual([
      ["SpeedyPlayer", 24],
      ["SteadyPlayer", 12],
      ["WrongFinal", 0],
    ]);
  });

  it("awards double points until 23:59:59 CET and stops at midnight CET (2027-01-01 00:00:00 CET)", async () => {
    // Align #1 Queen's end time with the real Dec 31 finale schedule (23:59:50 CET)
    await env.DB.prepare(
      `UPDATE songs SET estimated_start_utc = ?1, estimated_end_utc = ?2 WHERE rank = 1`,
    )
      .bind(DOUBLE_POINTS_END_UTC - 355, DOUBLE_POINTS_END_UTC - 10)
      .run();
    const queen = {
      ...finalSong(1),
      estimatedStartUtc: DOUBLE_POINTS_END_UTC - 355,
      estimatedEndUtc: DOUBLE_POINTS_END_UTC - 10,
    };

    // 1 second before midnight CET -> double points + speed bonus (4 pts)
    const beforeEnd = DOUBLE_POINTS_END_UTC - 1;
    const beforeApp = createApp({
      now: () => new Date(beforeEnd * 1000),
      fetchLiveFeed: noLiveFeedFetch(),
    });
    const p1 = await createTestPlayer(beforeApp, "JustInTime");
    await env.DB.prepare(
      `INSERT INTO question_views (player_id, song_rank, first_shown_at) VALUES (?1, 1, ?2)`,
    )
      .bind(p1.id, beforeEnd - 5)
      .run();
    const res1 = await beforeApp.request(
      "/api/answers",
      postJson({ playerId: p1.id, songRank: 1, answer: "A Night at the Opera" }),
      env,
      createExecutionContext(),
    );
    expect(res1.status).toBe(201);
    const body1 = (await res1.json()) as SubmitAnswerResponse;
    expect(body1.doublePoints).toBe(true);
    expect(body1.speedBonus).toBe(true);
    expect(body1.pointsAwarded).toBe(4);

    // Exactly at midnight CET -> post_broadcast, isDoublePointsDay: false, grace submission gets 1× only
    const atEnd = DOUBLE_POINTS_END_UTC;
    expect(atEnd).toBeLessThanOrEqual(queen.estimatedEndUtc + ANSWER_GRACE_PERIOD_SEC);
    const afterApp = createApp({
      now: () => new Date(atEnd * 1000),
      fetchLiveFeed: noLiveFeedFetch(),
    });
    const currentRes = await afterApp.request(
      "/api/current",
      undefined,
      env,
      createExecutionContext(),
    );
    const currentBody = (await currentRes.json()) as CurrentSongResponse;
    expect(currentBody.status).toBe("post_broadcast");
    expect(currentBody.isDoublePointsDay).toBe(false);

    const p2 = await createTestPlayer(afterApp, "NewYearGrace");
    const res2 = await afterApp.request(
      "/api/answers",
      postJson({ playerId: p2.id, songRank: 1, answer: "A Night at the Opera" }),
      env,
      createExecutionContext(),
    );
    expect(res2.status).toBe(201);
    const body2 = (await res2.json()) as SubmitAnswerResponse;
    expect(body2.doublePoints).toBe(false);
    expect(body2.speedBonus).toBe(false);
    expect(body2.pointsAwarded).toBe(1);
  });

  it("ignores doublePointsPreview for live submissions, honors it for demo submissions, and validates type", async () => {
    const dec25Song = finalSong(2000); // Medium (2 pts)
    const app = createApp({
      now: () => new Date((dec25Song.estimatedStartUtc + 10) * 1000),
      fetchLiveFeed: noLiveFeedFetch(),
    });
    const player = await createTestPlayer(app, "PreviewChecker");

    // Non-boolean validation -> 400
    const badRes = await app.request(
      "/api/answers",
      postJson({
        playerId: player.id,
        songRank: 2000,
        answer: "Saxophone",
        isDemo: true,
        doublePointsPreview: "yes",
      }),
      env,
      createExecutionContext(),
    );
    expect(badRes.status).toBe(400);

    // Live submission trying to spoof doublePointsPreview: true -> ignored (2 pts, not 4)
    const spoofRes = await app.request(
      "/api/answers",
      postJson({
        playerId: player.id,
        songRank: 2000,
        answer: "Saxophone",
        isDemo: false,
        doublePointsPreview: true,
      }),
      env,
      createExecutionContext(),
    );
    expect(spoofRes.status).toBe(201);
    const spoofBody = (await spoofRes.json()) as SubmitAnswerResponse;
    expect(spoofBody.doublePoints).toBe(false);
    expect(spoofBody.pointsAwarded).toBe(2);

    // Demo submission with doublePointsPreview: true -> honored (4 pts), isolated from live leaderboard
    const demoRes = await app.request(
      "/api/answers",
      postJson({
        playerId: player.id,
        songRank: 2000,
        answer: "Saxophone",
        isDemo: true,
        doublePointsPreview: true,
      }),
      env,
      createExecutionContext(),
    );
    expect(demoRes.status).toBe(201);
    const demoBody = (await demoRes.json()) as SubmitAnswerResponse;
    expect(demoBody.doublePoints).toBe(true);
    expect(demoBody.pointsAwarded).toBe(4);

    // Demo GET /api/current reveals doublePoints: true
    const demoCurrentRes = await app.request(
      `/api/current?demo=1&rank=2000&playerId=${player.id}`,
      undefined,
      env,
      createExecutionContext(),
    );
    const demoCurrent = (await demoCurrentRes.json()) as CurrentSongResponse;
    expect(demoCurrent.attempt?.doublePoints).toBe(true);
    expect(demoCurrent.attempt?.pointsAwarded).toBe(4);

    // Live leaderboard still shows 2 pts
    const liveLbRes = await app.request(
      "/api/leaderboard?demo=0",
      undefined,
      env,
      createExecutionContext(),
    );
    const liveLb = (await liveLbRes.json()) as LeaderboardResponse;
    expect(liveLb.players[0]?.totalPoints).toBe(2);
  });
});
