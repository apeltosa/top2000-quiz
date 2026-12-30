import { beforeEach, describe, expect, it } from "vitest";
import { createExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { buildSchedule } from "../src/shared/schedule-builder.ts";
import type { RawCsvSong, WrapupResponse } from "../src/shared/types.ts";
import { createApp } from "../src/worker/app.ts";
import {
  computeDifficultyBreakdown,
  isAiAnswerTypo,
  reconstructNameHistory,
} from "../src/worker/services/wrapup.ts";
import type { AppBindings } from "../src/worker/types.ts";
import { applyTestMigrations, seedSongs } from "./helpers/test-db.ts";

const PREVIEW_TOKEN = "super-secret-wrapup-token";

const SAMPLE_SONGS: RawCsvSong[] = Array.from({ length: 12 }, (_, idx) => {
  const rank = 2000 - idx;
  return {
    rank,
    artist: `Artist ${rank}`,
    title: `Song ${rank}`,
    year: 1990 + (idx % 10),
    dateCet: "2026-12-25",
    timeSlotCet: "00:00-01:00",
    dateEet: "2026-12-25",
    timeSlotEet: "01:00-02:00",
    difficulty: idx % 3 === 0 ? "Easy" : idx % 3 === 1 ? "Medium" : "Hard",
    question: `Question ${rank}?`,
    answer: rank === 2000 ? "Saxophone (played by Curtis Amy)" : `Answer ${rank}`,
    questionNl: `Vraag ${rank}?`,
    answerNl: rank === 2000 ? "Saxofoon (gespeeld door Curtis Amy)" : `Antwoord ${rank}`,
  };
});

// Add finale song #1 so broadcastEndUtc is Dec 31 23:00Z
SAMPLE_SONGS.push({
  rank: 1,
  artist: "Queen",
  title: "Bohemian Rhapsody",
  year: 1975,
  dateCet: "2026-12-31",
  timeSlotCet: "23:00-00:00",
  dateEet: "2027-01-01",
  timeSlotEet: "00:00-01:00",
  difficulty: "Easy",
  question: "Album?",
  answer: "A Night at the Opera",
  questionNl: "Album NL?",
  answerNl: "Een Nacht in de Opera",
});

const SCHEDULED_SONGS = buildSchedule(SAMPLE_SONGS);
const BROADCAST_END_SEC = Date.UTC(2027, 0, 1, 0, 0, 0) / 1000 - 3600; // 2026-12-31T23:00:00Z

function makeBindings(token?: string): AppBindings {
  return {
    DB: env.DB,
    AI: env.AI,
    ASSETS: env.ASSETS,
    NPO_LIVE_FEED_URL: env.NPO_LIVE_FEED_URL,
    ...(token !== undefined ? { WRAPUP_PREVIEW_TOKEN: token } : {}),
  };
}

async function insertPlayer(id: string, displayName: string, createdAt = 1000) {
  await env.DB.prepare(
    "INSERT INTO players (id, display_name, created_at) VALUES (?1, ?2, ?3)",
  )
    .bind(id, displayName, createdAt)
    .run();
}

async function insertNameChange(
  playerId: string,
  oldName: string,
  newName: string,
  changedAt: number,
) {
  await env.DB.prepare(
    "INSERT INTO player_name_history (player_id, old_name, new_name, changed_at) VALUES (?1, ?2, ?3, ?4)",
  )
    .bind(playerId, oldName, newName, changedAt)
    .run();
}

async function insertAnswer(params: {
  playerId: string;
  songRank: number;
  submittedText: string;
  isCorrect: 0 | 1;
  pointsAwarded: number;
  speedBonus?: 0 | 1;
  matchMethod: string;
  isDemo?: 0 | 1;
  submittedAt?: number;
}) {
  await env.DB.prepare(
    `INSERT INTO answers (
       player_id, song_rank, submitted_text,
       is_correct, points_awarded, speed_bonus, match_method,
       is_demo, submitted_at
     ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)`,
  )
    .bind(
      params.playerId,
      params.songRank,
      params.submittedText,
      params.isCorrect,
      params.pointsAwarded,
      params.speedBonus ?? 0,
      params.matchMethod,
      params.isDemo ?? 0,
      params.submittedAt ?? 2000,
    )
    .run();
}

describe("Wrap-up helpers", () => {
  it("reconstructs chronological name history for 0, multi-step, and circular renames", () => {
    expect(reconstructNameHistory("Solo", [])).toEqual({
      firstName: "Solo",
      nameHistory: ["Solo"],
    });

    expect(
      reconstructNameHistory("Carol", [
        { old_name: "Alice", new_name: "Bob" },
        { old_name: "Bob", new_name: "Carol" },
      ]),
    ).toEqual({
      firstName: "Alice",
      nameHistory: ["Alice", "Bob", "Carol"],
    });

    expect(
      reconstructNameHistory("Xavier", [
        { old_name: "Xavier", new_name: "Yuri" },
        { old_name: "Yuri", new_name: "Xavier" },
      ]),
    ).toEqual({
      firstName: "Xavier",
      nameHistory: ["Xavier", "Yuri", "Xavier"],
    });
  });

  it("identifies high-similarity AI typos while excluding paraphrases and exact matches", () => {
    expect(isAiAnswerTypo("Saxafone", "Saxophone (played by Curtis Amy)", "Saxofoon")).toBe(true);
    expect(isAiAnswerTypo("Bohemien Rapsody", "Bohemian Rhapsody", null)).toBe(true);
    // Dutch typo matched against NL official answer
    expect(isAiAnswerTypo("Saxofone", "Saxophone", "Saxofoon")).toBe(true);
    // Exact normalized match is not a typo
    expect(isAiAnswerTypo("Saxophone", "Saxophone", "Saxofoon")).toBe(false);
    // Low-similarity paraphrase is not counted as a typo
    expect(
      isAiAnswerTypo("the reed brass jazz horn", "Saxophone", "Saxofoon"),
    ).toBe(false);
  });

  it("computes difficultyBreakdown separating regular points and extra speed-bonus points", () => {
    const breakdown = computeDifficultyBreakdown([
      // Regular Easy (1 pt)
      {
        songRank: 2000,
        submittedAt: 100,
        pointsAwarded: 1,
        cumulativePoints: 1,
        speedBonus: false,
        doublePoints: false,
        dateCet: "2026-12-25",
        difficulty: "Easy",
      },
      // Easy + speed bonus (2 pts -> 1 regular + 1 speed)
      {
        songRank: 1997,
        submittedAt: 200,
        pointsAwarded: 2,
        cumulativePoints: 3,
        speedBonus: true,
        doublePoints: false,
        dateCet: "2026-12-25",
        difficulty: "Easy",
      },
      // Final Day Medium without speed bonus (4 pts -> 4 regular + 0 speed)
      {
        songRank: 50,
        submittedAt: 300,
        pointsAwarded: 4,
        cumulativePoints: 7,
        speedBonus: false,
        doublePoints: true,
        dateCet: "2026-12-31",
        difficulty: "Medium",
      },
      // Final Day Hard + speed bonus (12 pts -> 6 regular + 6 speed)
      {
        songRank: 10,
        submittedAt: 400,
        pointsAwarded: 12,
        cumulativePoints: 19,
        speedBonus: true,
        doublePoints: true,
        dateCet: "2026-12-31",
        difficulty: "Hard",
      },
    ]);

    expect(breakdown).toEqual({
      Easy: { totalPoints: 3, regularPoints: 2, speedBonusPoints: 1 },
      Medium: { totalPoints: 4, regularPoints: 4, speedBonusPoints: 0 },
      Hard: { totalPoints: 12, regularPoints: 6, speedBonusPoints: 6 },
    });
  });
});

describe("GET /api/wrapup", () => {
  beforeEach(async () => {
    await applyTestMigrations(env.DB);
    await env.DB.batch([
      env.DB.prepare("DELETE FROM player_name_history"),
      env.DB.prepare("DELETE FROM question_views"),
      env.DB.prepare("DELETE FROM answers"),
      env.DB.prepare("DELETE FROM players"),
      env.DB.prepare("DELETE FROM song_translations"),
      env.DB.prepare("DELETE FROM songs"),
    ]);
    await seedSongs(SCHEDULED_SONGS, env.DB);
  });

  it("blocks access with 403 before broadcast end unless valid preview token is provided", async () => {
    const preEndApp = createApp({
      now: () => new Date((BROADCAST_END_SEC - 60) * 1000),
    });

    // No token
    const noTokenRes = await preEndApp.request(
      "/api/wrapup",
      undefined,
      makeBindings(PREVIEW_TOKEN),
      createExecutionContext(),
    );
    expect(noTokenRes.status).toBe(403);
    expect(await noTokenRes.json()).toEqual({
      error: "Wrap-up is not available yet",
      code: "WRAPUP_NOT_AVAILABLE",
    });

    // Wrong token
    const badTokenRes = await preEndApp.request(
      "/api/wrapup",
      { headers: { "X-Wrapup-Preview-Token": "wrong-token" } },
      makeBindings(PREVIEW_TOKEN),
      createExecutionContext(),
    );
    expect(badTokenRes.status).toBe(403);

    // ?at= spoofing past broadcast end must still return 403
    const spoofRes = await preEndApp.request(
      "/api/wrapup?at=2027-01-05T00:00:00Z",
      undefined,
      makeBindings(PREVIEW_TOKEN),
      createExecutionContext(),
    );
    expect(spoofRes.status).toBe(403);

    // Unset secret denies even non-empty token headers
    const unsetSecretRes = await preEndApp.request(
      "/api/wrapup",
      { headers: { "X-Wrapup-Preview-Token": PREVIEW_TOKEN } },
      makeBindings(undefined),
      createExecutionContext(),
    );
    expect(unsetSecretRes.status).toBe(403);

    // Valid token succeeds with isPreview: true
    const okRes = await preEndApp.request(
      "/api/wrapup",
      { headers: { "X-Wrapup-Preview-Token": PREVIEW_TOKEN } },
      makeBindings(PREVIEW_TOKEN),
      createExecutionContext(),
    );
    expect(okRes.status).toBe(200);
    const okBody = (await okRes.json()) as WrapupResponse;
    expect(okBody.available).toBe(true);
    expect(okBody.isPreview).toBe(true);
    expect(okBody.isMock).toBe(false);
    expect(okBody.broadcastStartUtc).toBeTypeOf("number");
    expect(okBody.broadcastEndUtc).toBe(BROADCAST_END_SEC);
    expect(okBody.personalProgression).toBeNull();

    // Valid token + ?mock=1 returns rich mock wrap-up data including personalProgression
    const mockRes = await preEndApp.request(
      "/api/wrapup?mock=1&lang=nl",
      { headers: { "X-Wrapup-Preview-Token": PREVIEW_TOKEN } },
      makeBindings(PREVIEW_TOKEN),
      createExecutionContext(),
    );
    expect(mockRes.status).toBe(200);
    const mockBody = (await mockRes.json()) as WrapupResponse;
    expect(mockBody.isPreview).toBe(true);
    expect(mockBody.isMock).toBe(true);
    expect(mockBody.podium).toHaveLength(3);
    expect(mockBody.podium[0]?.nameHistory.length).toBeGreaterThan(1);
    expect(mockBody.awards.stormTrooper.winners[0]?.examples?.[0]?.officialAnswer).toContain(
      "Saxofoon",
    );
    expect(mockBody.personalProgression).not.toBeNull();
    expect(mockBody.personalProgression!.points.length).toBeGreaterThan(0);
    const lastMockPt =
      mockBody.personalProgression!.points[
        mockBody.personalProgression!.points.length - 1
      ];
    expect(lastMockPt?.cumulativePoints).toBe(
      mockBody.personalProgression!.totalPoints,
    );
    expect(mockBody.personalProgression!.bestDay?.dateCet).toBe("2026-12-31");
    const mockBreakdown = mockBody.personalProgression!.difficultyBreakdown;
    expect(
      mockBreakdown.Easy.totalPoints +
        mockBreakdown.Medium.totalPoints +
        mockBreakdown.Hard.totalPoints,
    ).toBe(mockBody.personalProgression!.totalPoints);
    for (const diff of ["Easy", "Medium", "Hard"] as const) {
      expect(mockBreakdown[diff].totalPoints).toBeGreaterThan(0);
      expect(mockBreakdown[diff].speedBonusPoints).toBeGreaterThan(0);
      expect(
        mockBreakdown[diff].regularPoints + mockBreakdown[diff].speedBonusPoints,
      ).toBe(mockBreakdown[diff].totalPoints);
    }
  });

  it("allows unauthenticated access after broadcast end and ignores ?mock=1 / ?demo=1 without token", async () => {
    await insertPlayer("p1", "Champion", 100);
    await insertAnswer({
      playerId: "p1",
      songRank: 2000,
      submittedText: "Saxophone",
      isCorrect: 1,
      pointsAwarded: 2,
      matchMethod: "exact",
      isDemo: 0,
    });
    await insertAnswer({
      playerId: "p1",
      songRank: 1999,
      submittedText: "Wrong demo",
      isCorrect: 0,
      pointsAwarded: 0,
      matchMethod: "none",
      isDemo: 1,
    });

    const postEndApp = createApp({
      now: () => new Date(BROADCAST_END_SEC * 1000),
    });

    const res = await postEndApp.request(
      "/api/wrapup?mock=1&demo=1",
      undefined,
      makeBindings(PREVIEW_TOKEN),
      createExecutionContext(),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as WrapupResponse;
    expect(body.isPreview).toBe(false);
    expect(body.isMock).toBe(false);
    // Live only: demo answer must be ignored
    expect(body.summary.totalAnswers).toBe(1);
    expect(body.podium[0]?.displayName).toBe("Champion");
  });

  it("computes podium name histories and all four special awards accurately", async () => {
    await insertPlayer("p1", "Final Alice", 100);
    await insertPlayer("p2", "Bob Speed", 101);
    await insertPlayer("p3", "Carol Steady", 102);
    await insertPlayer("p4", "Inactive", 103);

    await insertNameChange("p1", "Orig Alice", "Mid Alice", 200);
    await insertNameChange("p1", "Mid Alice", "Final Alice", 300);
    await insertNameChange("p2", "Bob1", "Bob2", 210);
    await insertNameChange("p2", "Bob2", "Bob Speed", 310);

    // p1 (Alice): 11 answers total (10 correct, 1 wrong), 1 speed bonus, 2 typos (1 fuzzy + 1 high-sim AI)
    for (let i = 0; i < 10; i++) {
      const rank = 2000 - i;
      await insertAnswer({
        playerId: "p1",
        songRank: rank,
        submittedText: i === 0 ? "Saxafone" : i === 1 ? "Answr 1999" : `Answer ${rank}`,
        isCorrect: 1,
        pointsAwarded: i === 0 ? 4 : 2,
        speedBonus: i === 0 ? 1 : 0,
        matchMethod: i === 0 ? "fuzzy" : i === 1 ? "ai" : "exact",
        submittedAt: 1000 + i,
      });
    }
    // Low-similarity AI paraphrase must NOT count as a typo
    await insertAnswer({
      playerId: "p1",
      songRank: 1990,
      submittedText: "completely different words",
      isCorrect: 1,
      pointsAwarded: 2,
      matchMethod: "ai",
      submittedAt: 1015,
    });
    await insertAnswer({
      playerId: "p1",
      songRank: 1989,
      submittedText: "Nope",
      isCorrect: 0,
      pointsAwarded: 0,
      matchMethod: "none",
      submittedAt: 1016,
    });

    // p2 (Bob): 10 answers total (10 correct, 0 wrong), 3 speed bonuses -> wins Fastest Draw & Sharp Shooter
    for (let i = 0; i < 10; i++) {
      const rank = 2000 - i;
      await insertAnswer({
        playerId: "p2",
        songRank: rank,
        submittedText: `Answer ${rank}`,
        isCorrect: 1,
        pointsAwarded: i < 3 ? 2 : 1,
        speedBonus: i < 3 ? 1 : 0,
        matchMethod: "exact",
        submittedAt: 2000 + i,
      });
    }

    // p3 (Carol): only 1 answer (1 correct, 0 wrong) -> excluded from Sharp Shooter because p1/p2 have >= 10 answers
    await insertAnswer({
      playerId: "p3",
      songRank: 2000,
      submittedText: "Saxophone",
      isCorrect: 1,
      pointsAwarded: 2,
      matchMethod: "exact",
      submittedAt: 3000,
    });

    const postEndApp = createApp({
      now: () => new Date((BROADCAST_END_SEC + 10) * 1000),
    });

    const res = await postEndApp.request(
      "/api/wrapup?lang=nl",
      undefined,
      makeBindings(PREVIEW_TOKEN),
      createExecutionContext(),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as WrapupResponse;

    expect(body.summary).toEqual({
      totalPlayers: 4,
      totalAnswers: 23,
      totalCorrect: 22,
      totalSpeedBonuses: 4,
    });

    // Podium order & name histories
    expect(body.podium.map((p) => [p.rank, p.displayName, p.firstName, p.nameHistory])).toEqual([
      [1, "Final Alice", "Orig Alice", ["Orig Alice", "Mid Alice", "Final Alice"]],
      [2, "Bob Speed", "Bob1", ["Bob1", "Bob2", "Bob Speed"]],
      [3, "Carol Steady", "Carol Steady", ["Carol Steady"]],
    ]);

    // Fastest Draw -> Bob (3 speed bonuses)
    expect(body.awards.fastestDraw.winners.map((w) => [w.displayName, w.statValue])).toEqual([
      ["Bob Speed", 3],
    ]);

    // Sharp Shooter -> Bob (100% accuracy: 10/10; threshold = 10 excludes Carol's 1/1)
    expect(body.awards.sharpShooter.minAnswersThreshold).toBe(10);
    expect(body.awards.sharpShooter.winners.map((w) => [w.displayName, w.statValue])).toEqual([
      ["Bob Speed", 100],
    ]);

    // True Grit -> Alice (12 total answers)
    expect(body.awards.trueGrit.winners.map((w) => [w.displayName, w.statValue])).toEqual([
      ["Final Alice", 12],
    ]);

    // Storm Trooper -> Alice (2 typos: 1 fuzzy + 1 high-sim AI; paraphrase excluded; NL official answer localized)
    expect(body.awards.stormTrooper.winners).toHaveLength(1);
    expect(body.awards.stormTrooper.winners[0]?.displayName).toBe("Final Alice");
    expect(body.awards.stormTrooper.winners[0]?.statValue).toBe(2);
    expect(body.awards.stormTrooper.winners[0]?.examples?.[0]).toEqual({
      submittedText: "Saxafone",
      officialAnswer: "Saxofoon (gespeeld door Curtis Amy)",
      songRank: 2000,
    });
  });

  it("falls back Sharp Shooter threshold to 1 when no player has 10 answers and excludes 0-answer players", async () => {
    await insertPlayer("zero", "Zero Player", 100);
    await insertPlayer("one-ok", "One Right", 101);
    await insertPlayer("two-ok", "Two Right", 102);

    await insertAnswer({
      playerId: "one-ok",
      songRank: 2000,
      submittedText: "Saxophone",
      isCorrect: 1,
      pointsAwarded: 2,
      matchMethod: "exact",
    });
    await insertAnswer({
      playerId: "two-ok",
      songRank: 2000,
      submittedText: "Saxophone",
      isCorrect: 1,
      pointsAwarded: 2,
      matchMethod: "exact",
    });
    await insertAnswer({
      playerId: "two-ok",
      songRank: 1999,
      submittedText: "Answer 1999",
      isCorrect: 1,
      pointsAwarded: 1,
      matchMethod: "exact",
    });

    const postEndApp = createApp({
      now: () => new Date((BROADCAST_END_SEC + 10) * 1000),
    });

    const res = await postEndApp.request(
      "/api/wrapup",
      undefined,
      makeBindings(PREVIEW_TOKEN),
      createExecutionContext(),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as WrapupResponse;

    expect(body.awards.sharpShooter.minAnswersThreshold).toBe(1);
    // Both have 100% accuracy; tie-breaker picks most correct (Two Right: 2/2 beats One Right: 1/1)
    expect(body.awards.sharpShooter.winners.map((w) => [w.displayName, w.statValue])).toEqual([
      ["Two Right", 100],
    ]);
  });

  it("ranks Sharp Shooter by highest correct/total ratio, breaks exact ratio ties by correctCount, and excludes 0% accuracy", async () => {
    const extraSongs: RawCsvSong[] = Array.from({ length: 8 }, (_, idx) => {
      const rank = 1988 - idx;
      return {
        rank,
        artist: `Artist ${rank}`,
        title: `Song ${rank}`,
        year: 2000 + idx,
        dateCet: "2026-12-25",
        timeSlotCet: "01:00-02:00",
        dateEet: "2026-12-25",
        timeSlotEet: "02:00-03:00",
        difficulty: "Easy",
        question: `Question ${rank}?`,
        answer: `Answer ${rank}`,
      };
    });
    await seedSongs(buildSchedule(extraSongs), env.DB);

    const postEndApp = createApp({
      now: () => new Date((BROADCAST_END_SEC + 10) * 1000),
    });

    // 1. Higher ratio with more absolute wrong answers wins (17/20 = 85%, 3 wrong vs 8/10 = 80%, 2 wrong)
    await insertPlayer("twenty", "Ratio Winner", 100);
    await insertPlayer("ten", "Fewer Wrong", 101);
    for (let i = 0; i < 20; i++) {
      await insertAnswer({
        playerId: "twenty",
        songRank: 2000 - i,
        submittedText: i < 17 ? "ok" : "no",
        isCorrect: i < 17 ? 1 : 0,
        pointsAwarded: i < 17 ? 1 : 0,
        matchMethod: i < 17 ? "exact" : "none",
      });
    }
    for (let i = 0; i < 10; i++) {
      await insertAnswer({
        playerId: "ten",
        songRank: 2000 - i,
        submittedText: i < 8 ? "ok" : "no",
        isCorrect: i < 8 ? 1 : 0,
        pointsAwarded: i < 8 ? 1 : 0,
        matchMethod: i < 8 ? "exact" : "none",
      });
    }

    const ratioRes = await postEndApp.request(
      "/api/wrapup",
      undefined,
      makeBindings(PREVIEW_TOKEN),
      createExecutionContext(),
    );
    expect(ratioRes.status).toBe(200);
    const ratioBody = (await ratioRes.json()) as WrapupResponse;
    expect(ratioBody.awards.sharpShooter.winners.map((w) => [w.displayName, w.statValue])).toEqual([
      ["Ratio Winner", 85],
    ]);

    // 2. Exact ratio tie breaks by highest correctCount (18/20 = 90% beats 9/10 = 90%)
    await env.DB.batch([
      env.DB.prepare("DELETE FROM answers"),
      env.DB.prepare("DELETE FROM players"),
    ]);
    await insertPlayer("tie-high", "Eighteen of Twenty", 100);
    await insertPlayer("tie-low", "Nine of Ten", 101);
    for (let i = 0; i < 20; i++) {
      await insertAnswer({
        playerId: "tie-high",
        songRank: 2000 - i,
        submittedText: i < 18 ? "ok" : "no",
        isCorrect: i < 18 ? 1 : 0,
        pointsAwarded: i < 18 ? 1 : 0,
        matchMethod: i < 18 ? "exact" : "none",
      });
    }
    for (let i = 0; i < 10; i++) {
      await insertAnswer({
        playerId: "tie-low",
        songRank: 2000 - i,
        submittedText: i < 9 ? "ok" : "no",
        isCorrect: i < 9 ? 1 : 0,
        pointsAwarded: i < 9 ? 1 : 0,
        matchMethod: i < 9 ? "exact" : "none",
      });
    }

    const tieRes = await postEndApp.request(
      "/api/wrapup",
      undefined,
      makeBindings(PREVIEW_TOKEN),
      createExecutionContext(),
    );
    expect(tieRes.status).toBe(200);
    const tieBody = (await tieRes.json()) as WrapupResponse;
    expect(tieBody.awards.sharpShooter.winners.map((w) => [w.displayName, w.statValue])).toEqual([
      ["Eighteen of Twenty", 90],
    ]);

    // 3. 0% accuracy (0/10) yields no winner
    await env.DB.batch([
      env.DB.prepare("DELETE FROM answers"),
      env.DB.prepare("DELETE FROM players"),
    ]);
    await insertPlayer("zero-pct", "All Wrong", 100);
    for (let i = 0; i < 10; i++) {
      await insertAnswer({
        playerId: "zero-pct",
        songRank: 2000 - i,
        submittedText: "no",
        isCorrect: 0,
        pointsAwarded: 0,
        matchMethod: "none",
      });
    }

    const zeroRes = await postEndApp.request(
      "/api/wrapup",
      undefined,
      makeBindings(PREVIEW_TOKEN),
      createExecutionContext(),
    );
    expect(zeroRes.status).toBe(200);
    const zeroBody = (await zeroRes.json()) as WrapupResponse;
    expect(zeroBody.awards.sharpShooter.winners).toEqual([]);
  });

  it("computes personalProgression accurately with cumulative totals, bestDay, doublePoints, empty states, and demo isolation", async () => {
    await insertPlayer("p1", "Top Player", 100);
    await insertPlayer("p2", "Progression Hero", 101);
    await insertPlayer("p3", "Wrong Only", 102);
    await insertPlayer("p4", "Never Played", 103);

    // p1 leads overall with 20 points
    await insertAnswer({
      playerId: "p1",
      songRank: 2000,
      submittedText: "Saxophone",
      isCorrect: 1,
      pointsAwarded: 20,
      matchMethod: "exact",
      submittedAt: Date.UTC(2026, 11, 25, 1, 0) / 1000,
    });

    // p2: two scoring answers on Dec 25 (2 + 6 with speedBonus) and one Final Day double-points answer on Dec 31 (song #1 base Easy = 1, speed+double = 4)
    const ts1 = Date.UTC(2026, 11, 25, 0, 10) / 1000;
    const ts2 = Date.UTC(2026, 11, 25, 0, 20) / 1000;
    const tsWrong = Date.UTC(2026, 11, 25, 0, 25) / 1000;
    const ts3 = Date.UTC(2026, 11, 31, 22, 50) / 1000;
    const tsDemo = Date.UTC(2026, 11, 20, 12, 0) / 1000;

    await insertAnswer({
      playerId: "p2",
      songRank: 2000, // Easy -> base 1
      submittedText: "Saxophone",
      isCorrect: 1,
      pointsAwarded: 2, // speed bonus 2x
      speedBonus: 1,
      matchMethod: "exact",
      submittedAt: ts1,
    });
    await insertAnswer({
      playerId: "p2",
      songRank: 1998, // Hard -> base 3
      submittedText: "Answer 1998",
      isCorrect: 1,
      pointsAwarded: 6, // speed bonus 2x (NOT double-points day)
      speedBonus: 1,
      matchMethod: "exact",
      submittedAt: ts2,
    });
    await insertAnswer({
      playerId: "p2",
      songRank: 1999,
      submittedText: "Wrong",
      isCorrect: 0,
      pointsAwarded: 0,
      matchMethod: "none",
      submittedAt: tsWrong,
    });
    await insertAnswer({
      playerId: "p2",
      songRank: 1, // Easy -> base 1 on Dec 31 Final Day
      submittedText: "A Night at the Opera",
      isCorrect: 1,
      pointsAwarded: 4, // 2x final day * 2x speed bonus
      speedBonus: 1,
      matchMethod: "exact",
      submittedAt: ts3,
    });
    // Isolated demo answer for p2 (rank 1997 is Easy -> base 1 pt)
    await insertAnswer({
      playerId: "p2",
      songRank: 1997,
      submittedText: "Answer 1997",
      isCorrect: 1,
      pointsAwarded: 1,
      matchMethod: "exact",
      isDemo: 1,
      submittedAt: tsDemo,
    });

    // p3: only wrong answer
    await insertAnswer({
      playerId: "p3",
      songRank: 2000,
      submittedText: "Guitar",
      isCorrect: 0,
      pointsAwarded: 0,
      matchMethod: "none",
      submittedAt: ts1,
    });

    const postEndApp = createApp({
      now: () => new Date((BROADCAST_END_SEC + 10) * 1000),
    });

    // Without playerId -> null
    const noIdRes = await postEndApp.request(
      "/api/wrapup",
      undefined,
      makeBindings(PREVIEW_TOKEN),
      createExecutionContext(),
    );
    expect(noIdRes.status).toBe(200);
    expect(((await noIdRes.json()) as WrapupResponse).personalProgression).toBeNull();

    // Unknown playerId -> null
    const unknownRes = await postEndApp.request(
      "/api/wrapup?playerId=does-not-exist",
      undefined,
      makeBindings(PREVIEW_TOKEN),
      createExecutionContext(),
    );
    expect(unknownRes.status).toBe(200);
    expect(((await unknownRes.json()) as WrapupResponse).personalProgression).toBeNull();

    // Live progression for p2 (excludes demo answer)
    const p2Res = await postEndApp.request(
      "/api/wrapup?playerId=p2",
      undefined,
      makeBindings(PREVIEW_TOKEN),
      createExecutionContext(),
    );
    expect(p2Res.status).toBe(200);
    const p2Body = (await p2Res.json()) as WrapupResponse;
    expect(p2Body.broadcastStartUtc).toBeTypeOf("number");
    expect(p2Body.personalProgression).toEqual({
      playerId: "p2",
      displayName: "Progression Hero",
      rank: 2,
      totalPlayers: 4,
      totalPoints: 12,
      correctCount: 3,
      answeredCount: 4,
      speedBonusCount: 3,
      bestDay: { dateCet: "2026-12-25", points: 8 },
      difficultyBreakdown: {
        Easy: { totalPoints: 6, regularPoints: 3, speedBonusPoints: 3 },
        Medium: { totalPoints: 0, regularPoints: 0, speedBonusPoints: 0 },
        Hard: { totalPoints: 6, regularPoints: 3, speedBonusPoints: 3 },
      },
      points: [
        {
          songRank: 2000,
          submittedAt: ts1,
          pointsAwarded: 2,
          cumulativePoints: 2,
          speedBonus: true,
          doublePoints: false,
          dateCet: "2026-12-25",
          difficulty: "Easy",
        },
        {
          songRank: 1998,
          submittedAt: ts2,
          pointsAwarded: 6,
          cumulativePoints: 8,
          speedBonus: true,
          doublePoints: false,
          dateCet: "2026-12-25",
          difficulty: "Hard",
        },
        {
          songRank: 1,
          submittedAt: ts3,
          pointsAwarded: 4,
          cumulativePoints: 12,
          speedBonus: true,
          doublePoints: true,
          dateCet: "2026-12-31",
          difficulty: "Easy",
        },
      ],
    });

    // Wrong-only player (p3)
    const p3Res = await postEndApp.request(
      "/api/wrapup?playerId=p3",
      undefined,
      makeBindings(PREVIEW_TOKEN),
      createExecutionContext(),
    );
    const p3Body = (await p3Res.json()) as WrapupResponse;
    expect(p3Body.personalProgression).toEqual({
      playerId: "p3",
      displayName: "Wrong Only",
      rank: 3,
      totalPlayers: 4,
      totalPoints: 0,
      correctCount: 0,
      answeredCount: 1,
      speedBonusCount: 0,
      bestDay: null,
      difficultyBreakdown: {
        Easy: { totalPoints: 0, regularPoints: 0, speedBonusPoints: 0 },
        Medium: { totalPoints: 0, regularPoints: 0, speedBonusPoints: 0 },
        Hard: { totalPoints: 0, regularPoints: 0, speedBonusPoints: 0 },
      },
      points: [],
    });

    // Zero-answer player (p4)
    const p4Res = await postEndApp.request(
      "/api/wrapup?playerId=p4",
      undefined,
      makeBindings(PREVIEW_TOKEN),
      createExecutionContext(),
    );
    const p4Body = (await p4Res.json()) as WrapupResponse;
    expect(p4Body.personalProgression).toEqual({
      playerId: "p4",
      displayName: "Never Played",
      rank: 4,
      totalPlayers: 4,
      totalPoints: 0,
      correctCount: 0,
      answeredCount: 0,
      speedBonusCount: 0,
      bestDay: null,
      difficultyBreakdown: {
        Easy: { totalPoints: 0, regularPoints: 0, speedBonusPoints: 0 },
        Medium: { totalPoints: 0, regularPoints: 0, speedBonusPoints: 0 },
        Hard: { totalPoints: 0, regularPoints: 0, speedBonusPoints: 0 },
      },
      points: [],
    });

    // Preview ?demo=1&playerId=p2 includes ONLY demo answers
    const demoRes = await postEndApp.request(
      "/api/wrapup?demo=1&playerId=p2",
      { headers: { "X-Wrapup-Preview-Token": PREVIEW_TOKEN } },
      makeBindings(PREVIEW_TOKEN),
      createExecutionContext(),
    );
    expect(demoRes.status).toBe(200);
    const demoBody = (await demoRes.json()) as WrapupResponse;
    expect(demoBody.personalProgression?.totalPoints).toBe(1);
    expect(demoBody.personalProgression?.correctCount).toBe(1);
    expect(demoBody.personalProgression?.answeredCount).toBe(1);
    expect(demoBody.personalProgression?.difficultyBreakdown).toEqual({
      Easy: { totalPoints: 1, regularPoints: 1, speedBonusPoints: 0 },
      Medium: { totalPoints: 0, regularPoints: 0, speedBonusPoints: 0 },
      Hard: { totalPoints: 0, regularPoints: 0, speedBonusPoints: 0 },
    });
    expect(demoBody.personalProgression?.points).toEqual([
      {
        songRank: 1997,
        submittedAt: tsDemo,
        pointsAwarded: 1,
        cumulativePoints: 1,
        speedBonus: false,
        doublePoints: false,
        dateCet: "2026-12-25",
        difficulty: "Easy",
      },
    ]);
  });
});
