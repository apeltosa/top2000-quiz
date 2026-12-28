import { beforeEach, describe, expect, it, vi } from "vitest";
import { createExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { DEFAULT_HOUR_START_OFFSET_SEC } from "../src/shared/constants.ts";
import type {
  CurrentSongResponse,
  LeaderboardResponse,
  PlayerResponse,
  SubmitAnswerResponse,
} from "../src/shared/types.ts";
import { createApp } from "../src/worker/app.ts";
import { applyTestMigrations, seedFullSchedule } from "./helpers/test-db.ts";

const PRE_BROADCAST_DATE = new Date("2026-12-22T12:00:00Z");

describe("Preview / Time-Travel mode (demo=1)", () => {
  beforeEach(async () => {
    await applyTestMigrations(env.DB);
    await env.DB.batch([
      env.DB.prepare("DELETE FROM answers"),
      env.DB.prepare("DELETE FROM players"),
      env.DB.prepare("DELETE FROM live_cache"),
    ]);
    await seedFullSchedule(env.DB);
  });

  it("serves #2000, #1000, and #1 in preview mode outside broadcast window without calling the live feed", async () => {
    const fetchLiveFeed = vi.fn<typeof fetch>(() => {
      throw new Error("Live feed must never be called in preview mode");
    });

    const app = createApp({
      now: () => PRE_BROADCAST_DATE,
      fetchLiveFeed,
    });

    // Default rank when omitted -> #2000 (opening song)
    const defaultRes = await app.request(
      "/api/current?demo=1",
      undefined,
      env,
      createExecutionContext(),
    );
    expect(defaultRes.status).toBe(200);
    const defaultBody = (await defaultRes.json()) as CurrentSongResponse;
    expect(defaultBody.status).toBe("playing");
    expect(defaultBody.source).toBe("preview");
    expect(defaultBody.nextEventUtc).toBeNull();
    expect(defaultBody.attempt).toBeNull();
    expect(defaultBody.questionShownAt).toBeNull();
    expect(defaultBody.song?.rank).toBe(2000);
    expect(defaultBody.song?.artist).toBe("The Doors");
    expect(defaultBody.song?.title).toBe("Touch Me");
    expect("officialAnswer" in (defaultBody.song ?? {})).toBe(false);
    expect(defaultBody.upcomingSong?.rank).toBe(1999);
    expect(defaultBody.broadcastStartUtc).toBe(
      Date.UTC(2026, 11, 24, 23, 0, 0) / 1000,
    );

    // Explicit rank #1000 -> upcomingSong is #999
    const midRes = await app.request(
      "/api/current?demo=1&rank=1000",
      undefined,
      env,
      createExecutionContext(),
    );
    expect(midRes.status).toBe(200);
    const midBody = (await midRes.json()) as CurrentSongResponse;
    expect(midBody.status).toBe("playing");
    expect(midBody.source).toBe("preview");
    expect(midBody.questionShownAt).toBeNull();
    expect(midBody.song?.rank).toBe(1000);
    expect("officialAnswer" in (midBody.song ?? {})).toBe(false);
    expect(midBody.upcomingSong?.rank).toBe(999);

    // Final song #1 -> upcomingSong is null
    const finalRes = await app.request(
      "/api/current?demo=1&rank=1",
      undefined,
      env,
      createExecutionContext(),
    );
    expect(finalRes.status).toBe(200);
    const finalBody = (await finalRes.json()) as CurrentSongResponse;
    expect(finalBody.status).toBe("playing");
    expect(finalBody.source).toBe("preview");
    expect(finalBody.questionShownAt).toBeNull();
    expect(finalBody.song?.rank).toBe(1);
    expect(finalBody.song?.artist).toBe("Queen");
    expect(finalBody.song?.title).toBe("Bohemian Rhapsody");
    expect("officialAnswer" in (finalBody.song ?? {})).toBe(false);
    expect(finalBody.upcomingSong).toBeNull();

    expect(fetchLiveFeed).not.toHaveBeenCalled();
  });

  it("rejects invalid rank and demo query parameters with 400", async () => {
    const app = createApp({ now: () => PRE_BROADCAST_DATE });

    for (const rank of ["0", "2001", "-1", "abc", "12.5"]) {
      const res = await app.request(
        `/api/current?demo=1&rank=${encodeURIComponent(rank)}`,
        undefined,
        env,
        createExecutionContext(),
      );
      expect(res.status, `expected 400 for rank=${rank}`).toBe(400);
      expect(await res.json()).toEqual({
        error: "rank must be an integer between 1 and 2000",
      });
    }

    const badDemoRes = await app.request(
      "/api/current?demo=true&rank=2000",
      undefined,
      env,
      createExecutionContext(),
    );
    expect(badDemoRes.status).toBe(400);
    expect(await badDemoRes.json()).toEqual({
      error: "demo query parameter must be 0 or 1",
    });
  });

  it("isolates demo answers, officialAnswer reveal, duplicate checks, and leaderboards from live mode", async () => {
    const song2000StartSec =
      Date.UTC(2026, 11, 24, 23, 0, 0) / 1000 + DEFAULT_HOUR_START_OFFSET_SEC;
    const preApp = createApp({ now: () => PRE_BROADCAST_DATE });

    // Create a player
    const playerRes = await preApp.request(
      "/api/players",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayName: "TimeTraveler" }),
      },
      env,
      createExecutionContext(),
    );
    expect(playerRes.status).toBe(201);
    const player = (await playerRes.json()) as PlayerResponse;

    // Before demo attempt: officialAnswer MUST be hidden
    const beforeDemoRes = await preApp.request(
      `/api/current?demo=1&rank=2000&playerId=${player.id}`,
      undefined,
      env,
      createExecutionContext(),
    );
    expect(beforeDemoRes.status).toBe(200);
    const beforeDemo = (await beforeDemoRes.json()) as CurrentSongResponse;
    expect(beforeDemo.attempt).toBeNull();
    expect(beforeDemo.questionShownAt).toBeNull();
    expect("officialAnswer" in (beforeDemo.song ?? {})).toBe(false);

    // Submit demo answer for #2000 (The Doors - Touch Me -> Saxophone, Medium = 2 pts)
    const demoSubmitRes = await preApp.request(
      "/api/answers",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          playerId: player.id,
          songRank: 2000,
          answer: "Saxophone",
          isDemo: true,
        }),
      },
      env,
      createExecutionContext(),
    );
    expect(demoSubmitRes.status).toBe(201);
    const demoSubmit = (await demoSubmitRes.json()) as SubmitAnswerResponse;
    expect(demoSubmit.isCorrect).toBe(true);
    expect(demoSubmit.speedBonus).toBe(false);
    expect(demoSubmit.pointsAwarded).toBe(2);
    expect(demoSubmit.officialAnswer).toBe("Saxophone (played by Curtis Amy)");
    expect(demoSubmit.playerTotals.totalPoints).toBe(2);
    expect(demoSubmit.playerTotals.mediumCount).toBe(1);

    // Duplicate demo attempt returns 409
    const dupDemoRes = await preApp.request(
      "/api/answers",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          playerId: player.id,
          songRank: 2000,
          answer: "Saxophone",
          isDemo: true,
        }),
      },
      env,
      createExecutionContext(),
    );
    expect(dupDemoRes.status).toBe(409);

    // After demo attempt: GET /api/current?demo=1 reveals attempt & officialAnswer
    const afterDemoRes = await preApp.request(
      `/api/current?demo=1&rank=2000&playerId=${player.id}`,
      undefined,
      env,
      createExecutionContext(),
    );
    expect(afterDemoRes.status).toBe(200);
    const afterDemo = (await afterDemoRes.json()) as CurrentSongResponse;
    expect(afterDemo.attempt).not.toBeNull();
    expect(afterDemo.questionShownAt).toBeNull();
    expect(afterDemo.attempt?.isCorrect).toBe(true);
    expect(afterDemo.attempt?.speedBonus).toBe(false);
    expect(afterDemo.attempt?.pointsAwarded).toBe(2);
    expect(afterDemo.song?.officialAnswer).toBe(
      "Saxophone (played by Curtis Amy)",
    );

    // Demo leaderboard shows 2 pts; live leaderboard stays at 0 pts
    const demoLbRes = await preApp.request(
      `/api/leaderboard?demo=1&playerId=${player.id}`,
      undefined,
      env,
      createExecutionContext(),
    );
    expect(demoLbRes.status).toBe(200);
    const demoLb = (await demoLbRes.json()) as LeaderboardResponse;
    expect(demoLb.isDemo).toBe(true);
    expect(demoLb.players[0]?.totalPoints).toBe(2);
    expect(demoLb.players[0]?.correctCount).toBe(1);

    const liveLbBeforeRes = await preApp.request(
      `/api/leaderboard?demo=0&playerId=${player.id}`,
      undefined,
      env,
      createExecutionContext(),
    );
    expect(liveLbBeforeRes.status).toBe(200);
    const liveLbBefore = (await liveLbBeforeRes.json()) as LeaderboardResponse;
    expect(liveLbBefore.isDemo).toBe(false);
    expect(liveLbBefore.players[0]?.totalPoints).toBe(0);
    expect(liveLbBefore.players[0]?.correctCount).toBe(0);

    // During live broadcast of #2000: demo attempt does NOT leak or block live play
    const liveApp = createApp({
      now: () => new Date((song2000StartSec + 30) * 1000),
      fetchLiveFeed: vi.fn<typeof fetch>(() =>
        Promise.resolve(new Response(JSON.stringify({ data: [] }), { status: 200 })),
      ),
    });

    const liveCurrentRes = await liveApp.request(
      `/api/current?playerId=${player.id}`,
      undefined,
      env,
      createExecutionContext(),
    );
    expect(liveCurrentRes.status).toBe(200);
    const liveCurrent = (await liveCurrentRes.json()) as CurrentSongResponse;
    expect(liveCurrent.status).toBe("playing");
    expect(liveCurrent.song?.rank).toBe(2000);
    expect(liveCurrent.attempt).toBeNull();
    expect("officialAnswer" in (liveCurrent.song ?? {})).toBe(false);

    // Same player can answer #2000 independently in live mode (wrong answer -> 0 pts)
    const liveSubmitRes = await liveApp.request(
      "/api/answers",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          playerId: player.id,
          songRank: 2000,
          answer: "Trumpet",
          isDemo: false,
        }),
      },
      env,
      createExecutionContext(),
    );
    expect(liveSubmitRes.status).toBe(201);
    const liveSubmit = (await liveSubmitRes.json()) as SubmitAnswerResponse;
    expect(liveSubmit.isCorrect).toBe(false);
    expect(liveSubmit.pointsAwarded).toBe(0);
    expect(liveSubmit.playerTotals.totalPoints).toBe(0);

    // Demo score remains intact at 2 pts
    const demoLbAfterRes = await liveApp.request(
      `/api/leaderboard?demo=1&playerId=${player.id}`,
      undefined,
      env,
      createExecutionContext(),
    );
    const demoLbAfter = (await demoLbAfterRes.json()) as LeaderboardResponse;
    expect(demoLbAfter.players[0]?.totalPoints).toBe(2);
    expect(demoLbAfter.players[0]?.correctCount).toBe(1);
  });
});
