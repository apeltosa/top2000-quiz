import { beforeEach, describe, expect, it } from "vitest";
import { createExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { buildSchedule } from "../src/shared/schedule-builder.ts";
import type {
  LeaderboardResponse,
  PlayerResponse,
  RawCsvSong,
} from "../src/shared/types.ts";
import { createApp } from "../src/worker/app.ts";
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

async function createPlayerAt(
  displayName: string,
  epochSec: number,
): Promise<PlayerResponse> {
  const app = createApp({ now: () => new Date(epochSec * 1000) });
  const res = await app.request(
    "/api/players",
    postJson({ displayName }),
    env,
    createExecutionContext(),
  );
  expect(res.status).toBe(201);
  return (await res.json()) as PlayerResponse;
}

async function submitAnswerAt(params: {
  playerId: string;
  songRank: number;
  answer: string;
  epochSec: number;
  isDemo?: boolean;
}): Promise<void> {
  const app = createApp({ now: () => new Date(params.epochSec * 1000) });
  const res = await app.request(
    "/api/answers",
    postJson({
      playerId: params.playerId,
      songRank: params.songRank,
      answer: params.answer,
      isDemo: params.isDemo ?? false,
    }),
    env,
    createExecutionContext(),
  );
  expect(res.status).toBe(201);
}

describe("GET /api/leaderboard", () => {
  beforeEach(async () => {
    await applyTestMigrations(env.DB);
    await env.DB.batch([
      env.DB.prepare("DELETE FROM answers"),
      env.DB.prepare("DELETE FROM players"),
    ]);
    await seedSongs(SCHEDULED_SONGS, env.DB);
  });

  it("ranks players by totalPoints DESC with Easy/Medium/Hard counts strictly from correct answers and includes 0-point players", async () => {
    const tBase = songByRank(2000).estimatedStartUtc;
    const alice = await createPlayerAt("Alice", tBase);
    const bob = await createPlayerAt("Bob", tBase + 1);
    const charlie = await createPlayerAt("Charlie", tBase + 2);

    // Alice: 1 Hard (3 pts) + 1 Easy (1 pt) = 4 pts, plus 1 wrong Medium (should NOT count)
    await submitAnswerAt({
      playerId: alice.id,
      songRank: 1996, // Hard (3)
      answer: "The Netherlands",
      epochSec: songByRank(1996).estimatedStartUtc + 10,
    });
    await submitAnswerAt({
      playerId: alice.id,
      songRank: 1999, // Easy (1)
      answer: "Moscow",
      epochSec: songByRank(1999).estimatedStartUtc + 15,
    });
    await submitAnswerAt({
      playerId: alice.id,
      songRank: 2000, // Medium (wrong -> 0)
      answer: "Trumpet",
      epochSec: songByRank(2000).estimatedStartUtc + 20,
    });

    // Bob: 1 Medium (2 pts)
    await submitAnswerAt({
      playerId: bob.id,
      songRank: 2000, // Medium (2)
      answer: "Saxophone",
      epochSec: songByRank(2000).estimatedStartUtc + 25,
    });

    // Charlie: 0 answers (still appears on leaderboard with 0 points)

    const app = createApp();
    const res = await app.request(
      `/api/leaderboard?playerId=${bob.id}`,
      undefined,
      env,
      createExecutionContext(),
    );

    expect(res.status).toBe(200);
    const body = (await res.json()) as LeaderboardResponse;
    expect(body).toEqual({
      isDemo: false,
      players: [
        {
          rank: 1,
          playerId: alice.id,
          displayName: "Alice",
          totalPoints: 4,
          correctCount: 2,
          answeredCount: 3,
          easyCount: 1,
          mediumCount: 0,
          hardCount: 1,
          lastCorrectAt: songByRank(1996).estimatedStartUtc + 10,
        },
        {
          rank: 2,
          playerId: bob.id,
          displayName: "Bob",
          totalPoints: 2,
          correctCount: 1,
          answeredCount: 1,
          easyCount: 0,
          mediumCount: 1,
          hardCount: 0,
          lastCorrectAt: songByRank(2000).estimatedStartUtc + 25,
        },
        {
          rank: 3,
          playerId: charlie.id,
          displayName: "Charlie",
          totalPoints: 0,
          correctCount: 0,
          answeredCount: 0,
          easyCount: 0,
          mediumCount: 0,
          hardCount: 0,
          lastCorrectAt: null,
        },
      ],
    });
  });

  it("tie-breaks by correctCount DESC, then earliest lastCorrectAt ASC (nulls last), then createdAt ASC", async () => {
    const tBase = songByRank(2000).estimatedStartUtc;
    // Create players in deliberate order to verify createdAt tie-breaker
    const zeroLate = await createPlayerAt("ZeroLate", tBase + 50);
    const hardOnly = await createPlayerAt("HardOnly", tBase + 10);
    const threeEasy = await createPlayerAt("ThreeEasy", tBase + 20);
    const hardFast = await createPlayerAt("HardFast", tBase + 30);
    const zeroEarly = await createPlayerAt("ZeroEarly", tBase + 5);

    // ThreeEasy: 3 Easy correct = 3 pts, 3 correct (beats 3 pts with 1 correct!)
    await submitAnswerAt({
      playerId: threeEasy.id,
      songRank: 1999, // Easy (1)
      answer: "Moscow",
      epochSec: songByRank(1999).estimatedStartUtc + 5,
    });
    await submitAnswerAt({
      playerId: threeEasy.id,
      songRank: 1995, // Easy (1)
      answer: "Two days",
      epochSec: songByRank(1995).estimatedStartUtc + 5,
    });
    await submitAnswerAt({
      playerId: threeEasy.id,
      songRank: 1993, // Easy (1)
      answer: "school shooting",
      epochSec: songByRank(1993).estimatedStartUtc + 5,
    });

    // HardFast: 1 Hard correct = 3 pts, 1 correct, earlier lastCorrectAt (+10)
    // Plus a later WRONG answer (+40) that must NOT bump lastCorrectAt or counts
    await submitAnswerAt({
      playerId: hardFast.id,
      songRank: 1996, // Hard (3)
      answer: "Netherlands",
      epochSec: songByRank(1996).estimatedStartUtc + 10,
    });
    await submitAnswerAt({
      playerId: hardFast.id,
      songRank: 1992, // Hard (wrong -> 0)
      answer: "Wrong Actress",
      epochSec: songByRank(1992).estimatedStartUtc + 40,
    });

    // HardOnly: 1 Hard correct = 3 pts, 1 correct, later lastCorrectAt (+25)
    await submitAnswerAt({
      playerId: hardOnly.id,
      songRank: 1996, // Hard (3)
      answer: "The Netherlands",
      epochSec: songByRank(1996).estimatedStartUtc + 25,
    });

    // ZeroEarly & ZeroLate: 0 points, lastCorrectAt = null -> ordered after scored players, by createdAt ASC

    const app = createApp();
    const res = await app.request(
      "/api/leaderboard?demo=0",
      undefined,
      env,
      createExecutionContext(),
    );

    expect(res.status).toBe(200);
    const body = (await res.json()) as LeaderboardResponse;
    expect(body.isDemo).toBe(false);
    expect(body.players.map((p) => ({ rank: p.rank, name: p.displayName, pts: p.totalPoints, ok: p.correctCount, answered: p.answeredCount, last: p.lastCorrectAt }))).toEqual([
      {
        rank: 1,
        name: threeEasy.displayName,
        pts: 3,
        ok: 3,
        answered: 3,
        last: songByRank(1993).estimatedStartUtc + 5,
      },
      {
        rank: 2,
        name: hardFast.displayName,
        pts: 3,
        ok: 1,
        answered: 2,
        last: songByRank(1996).estimatedStartUtc + 10,
      },
      {
        rank: 3,
        name: hardOnly.displayName,
        pts: 3,
        ok: 1,
        answered: 1,
        last: songByRank(1996).estimatedStartUtc + 25,
      },
      {
        rank: 4,
        name: zeroEarly.displayName,
        pts: 0,
        ok: 0,
        answered: 0,
        last: null,
      },
      {
        rank: 5,
        name: zeroLate.displayName,
        pts: 0,
        ok: 0,
        answered: 0,
        last: null,
      },
    ]);
  });

  it("separates live and demo leaderboards and rejects invalid demo param", async () => {
    const tBase = songByRank(2000).estimatedStartUtc;
    const liveLeader = await createPlayerAt("LiveLeader", tBase);
    const demoLeader = await createPlayerAt("DemoLeader", tBase + 1);

    // LiveLeader scores 2 pts in live, 0 in demo (plus 1 wrong answer in demo)
    await submitAnswerAt({
      playerId: liveLeader.id,
      songRank: 2000, // Medium (2)
      answer: "Saxophone",
      epochSec: songByRank(2000).estimatedStartUtc + 10,
      isDemo: false,
    });
    await submitAnswerAt({
      playerId: liveLeader.id,
      songRank: 1999, // Easy (wrong -> 0)
      answer: "Paris",
      epochSec: tBase + 12,
      isDemo: true,
    });

    // DemoLeader scores 3 pts in demo, 0 in live (plus 1 wrong answer in live)
    await submitAnswerAt({
      playerId: demoLeader.id,
      songRank: 1992, // Hard (3)
      answer: "Florence Pugh",
      epochSec: tBase + 10,
      isDemo: true,
    });
    await submitAnswerAt({
      playerId: demoLeader.id,
      songRank: 1999, // Easy (wrong -> 0)
      answer: "Paris",
      epochSec: songByRank(1999).estimatedStartUtc + 12,
      isDemo: false,
    });

    const app = createApp();

    const liveRes = await app.request(
      "/api/leaderboard",
      undefined,
      env,
      createExecutionContext(),
    );
    expect(liveRes.status).toBe(200);
    const liveBody = (await liveRes.json()) as LeaderboardResponse;
    expect(liveBody.isDemo).toBe(false);
    expect(liveBody.players.map((p) => [p.displayName, p.totalPoints, p.correctCount, p.answeredCount, p.mediumCount, p.hardCount])).toEqual([
      ["LiveLeader", 2, 1, 1, 1, 0],
      ["DemoLeader", 0, 0, 1, 0, 0],
    ]);

    const demoRes = await app.request(
      "/api/leaderboard?demo=1",
      undefined,
      env,
      createExecutionContext(),
    );
    expect(demoRes.status).toBe(200);
    const demoBody = (await demoRes.json()) as LeaderboardResponse;
    expect(demoBody.isDemo).toBe(true);
    expect(demoBody.players.map((p) => [p.displayName, p.totalPoints, p.correctCount, p.answeredCount, p.mediumCount, p.hardCount])).toEqual([
      ["DemoLeader", 3, 1, 1, 0, 1],
      ["LiveLeader", 0, 0, 1, 0, 0],
    ]);

    const badRes = await app.request(
      "/api/leaderboard?demo=true",
      undefined,
      env,
      createExecutionContext(),
    );
    expect(badRes.status).toBe(400);
    expect(await badRes.json()).toEqual({
      error: "demo query parameter must be 0 or 1",
    });
  });

  it("counts answeredCount for wrong-only players without changing points, correctCount, or tie-break order", async () => {
    const tBase = songByRank(2000).estimatedStartUtc;
    const wrongOnlyEarly = await createPlayerAt("WrongOnlyEarly", tBase);
    const zeroLater = await createPlayerAt("ZeroLater", tBase + 10);

    await submitAnswerAt({
      playerId: wrongOnlyEarly.id,
      songRank: 2000, // Medium (wrong -> 0)
      answer: "Trumpet",
      epochSec: songByRank(2000).estimatedStartUtc + 5,
    });
    await submitAnswerAt({
      playerId: wrongOnlyEarly.id,
      songRank: 1999, // Easy (wrong -> 0)
      answer: "Paris",
      epochSec: songByRank(1999).estimatedStartUtc + 5,
    });

    const app = createApp();
    const res = await app.request(
      "/api/leaderboard",
      undefined,
      env,
      createExecutionContext(),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as LeaderboardResponse;
    expect(body).toEqual({
      isDemo: false,
      players: [
        {
          rank: 1,
          playerId: wrongOnlyEarly.id,
          displayName: "WrongOnlyEarly",
          totalPoints: 0,
          correctCount: 0,
          answeredCount: 2,
          easyCount: 0,
          mediumCount: 0,
          hardCount: 0,
          lastCorrectAt: null,
        },
        {
          rank: 2,
          playerId: zeroLater.id,
          displayName: "ZeroLater",
          totalPoints: 0,
          correctCount: 0,
          answeredCount: 0,
          easyCount: 0,
          mediumCount: 0,
          hardCount: 0,
          lastCorrectAt: null,
        },
      ],
    });
  });

  it("returns an empty players array when no players have registered yet", async () => {
    const app = createApp();
    const res = await app.request(
      "/api/leaderboard",
      undefined,
      env,
      createExecutionContext(),
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      isDemo: false,
      players: [],
    });
  });
});
