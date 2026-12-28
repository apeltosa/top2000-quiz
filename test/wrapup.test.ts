import { beforeEach, describe, expect, it } from "vitest";
import { createExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { buildSchedule } from "../src/shared/schedule-builder.ts";
import type { RawCsvSong, WrapupResponse } from "../src/shared/types.ts";
import { createApp } from "../src/worker/app.ts";
import {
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

    // Valid token + ?mock=1 returns rich mock wrap-up data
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
});
