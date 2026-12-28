import { beforeEach, describe, expect, it, vi } from "vitest";
import { createExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { buildSchedule } from "../src/shared/schedule-builder.ts";
import type {
  CurrentSongResponse,
  PlayerResponse,
  RawCsvSong,
  SubmitAnswerResponse,
} from "../src/shared/types.ts";
import { createApp } from "../src/worker/app.ts";
import type { AiJudgeBinding } from "../src/worker/services/ai-judge.ts";
import type { AppBindings } from "../src/worker/types.ts";
import { applyTestMigrations, seedSongs } from "./helpers/test-db.ts";

// Real curated trivia rows from the 2026 TOP 2000 CSV (exploration-notes.md)
const OPEN_ENDED_SONGS: RawCsvSong[] = [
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
    rank: 5,
    artist: "Pearl Jam",
    title: "Black",
    year: 1992,
    dateCet: "2026-12-31",
    timeSlotCet: "23:00-00:00",
    dateEet: "2027-01-01",
    timeSlotEet: "00:00-01:00",
    difficulty: "Medium",
    question:
      'Despite its popularity, why did Pearl Jam\'s "Black" never chart as an official commercial single upon release?',
    answer:
      "The band refused to release it as a single (or make a music video), feeling it was too personal",
  },
];

const SCHEDULED_SONGS = buildSchedule(OPEN_ENDED_SONGS);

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

function createEnvWithAi(ai: AiJudgeBinding | undefined): AppBindings {
  return {
    DB: env.DB,
    ASSETS: env.ASSETS,
    NPO_LIVE_FEED_URL: env.NPO_LIVE_FEED_URL,
    AI: ai,
  };
}

async function createTestPlayer(
  app: ReturnType<typeof createApp>,
  bindings: AppBindings,
  displayName = "JudgeTester",
): Promise<PlayerResponse> {
  const res = await app.request(
    "/api/players",
    postJson({ displayName }),
    bindings,
    createExecutionContext(),
  );
  expect(res.status).toBe(201);
  return (await res.json()) as PlayerResponse;
}

describe("Stage 2 Workers AI lenient judge fallback", () => {
  beforeEach(async () => {
    await applyTestMigrations(env.DB);
    await seedSongs(SCHEDULED_SONGS, env.DB);
  });

  it("accepts a paraphrased open-ended answer via Workers AI, records match_method='ai', and awards full difficulty points", async () => {
    const song = songByRank(5); // Medium (2 pts)
    const activeTime = new Date((song.estimatedStartUtc + 20) * 1000);
    const runSpy = vi.fn<AiJudgeBinding["run"]>(async () => ({
      response: '{"correct": true}',
    }));
    const bindings = createEnvWithAi({ run: runSpy });
    const app = createApp({ now: () => activeTime });
    const player = await createTestPlayer(app, bindings, "PearlJamFan");

    const submitRes = await app.request(
      "/api/answers",
      postJson({
        playerId: player.id,
        songRank: 5,
        answer: "They thought the song was too intimate to put out commercially",
      }),
      bindings,
      createExecutionContext(),
    );

    expect(submitRes.status).toBe(201);
    const body = (await submitRes.json()) as SubmitAnswerResponse;
    expect(body).toEqual({
      isCorrect: true,
      pointsAwarded: 4,
      speedBonus: false,
      doublePoints: true,
      officialAnswer: song.answer,
      matchMethod: "ai",
      submittedAt: song.estimatedStartUtc + 20,
      playerTotals: {
        totalPoints: 4,
        correctCount: 1,
        answeredCount: 1,
        easyCount: 0,
        mediumCount: 1,
        hardCount: 0,
        lastCorrectAt: song.estimatedStartUtc + 20,
      },
    });

    expect(runSpy).toHaveBeenCalledTimes(1);
    const firstCall = runSpy.mock.calls[0];
    expect(firstCall).toBeDefined();
    const [calledModel, calledInputs] = firstCall!;
    expect(calledModel).toBe("@cf/meta/llama-3.3-70b-instruct-fp8-fast");
    expect(calledInputs.temperature).toBe(0);
    expect(calledInputs.max_tokens).toBe(64);
    expect(calledInputs.messages).toHaveLength(2);
    expect(calledInputs.messages[1]?.content).toContain(song.question);
    expect(calledInputs.messages[1]?.content).toContain(song.answer);
    expect(calledInputs.messages[1]?.content).toContain(
      "They thought the song was too intimate to put out commercially",
    );

    // Persisted attempt on GET /api/current reflects matchMethod='ai' and full points
    const currentRes = await app.request(
      `/api/current?playerId=${player.id}&at=${song.estimatedStartUtc + 25}`,
      undefined,
      bindings,
      createExecutionContext(),
    );
    expect(currentRes.status).toBe(200);
    const current = (await currentRes.json()) as CurrentSongResponse;
    expect(current.attempt?.isCorrect).toBe(true);
    expect(current.attempt?.matchMethod).toBe("ai");
    expect(current.attempt?.doublePoints).toBe(true);
    expect(current.attempt?.pointsAwarded).toBe(4);
  });

  it("defensively parses markdown-fenced, prose-wrapped, direct-string, and object Workers AI responses", async () => {
    const song = songByRank(1993); // Easy (1 pt)
    const activeTime = new Date((song.estimatedStartUtc + 15) * 1000);
    const app = createApp({ now: () => activeTime });

    const responseShapes: Array<{ label: string; output: unknown }> = [
      {
        label: "markdown-fenced JSON",
        output: { response: '```json\n{"correct": true}\n```' },
      },
      {
        label: "prose-wrapped JSON",
        output: {
          response:
            'As a lenient pub quiz host, I accept this.\n{"correct": true}\nGreat answer!',
        },
      },
      {
        label: "direct JSON string",
        output: '{"correct": true}',
      },
      {
        label: "nested object response",
        output: { response: { correct: true } },
      },
      {
        label: "direct object response",
        output: { correct: true },
      },
    ];

    for (const shape of responseShapes) {
      const runSpy = vi.fn<AiJudgeBinding["run"]>(async () => shape.output);
      const bindings = createEnvWithAi({ run: runSpy });
      const player = await createTestPlayer(app, bindings, shape.label);

      const res = await app.request(
        "/api/answers",
        postJson({
          playerId: player.id,
          songRank: 1993,
          answer: "A kid having dark violent thoughts at school",
        }),
        bindings,
        createExecutionContext(),
      );

      expect(res.status, shape.label).toBe(201);
      const body = (await res.json()) as SubmitAnswerResponse;
      expect(body.isCorrect, shape.label).toBe(true);
      expect(body.matchMethod, shape.label).toBe("ai");
      expect(body.pointsAwarded, shape.label).toBe(1);
    }
  });

  it("keeps Stage 1 failure when Workers AI rejects a wrong answer", async () => {
    const song = songByRank(5);
    const activeTime = new Date((song.estimatedStartUtc + 20) * 1000);
    const runSpy = vi.fn<AiJudgeBinding["run"]>(async () => ({
      response: '{"correct": false}',
    }));
    const bindings = createEnvWithAi({ run: runSpy });
    const app = createApp({ now: () => activeTime });
    const player = await createTestPlayer(app, bindings, "WrongAnswer");

    const res = await app.request(
      "/api/answers",
      postJson({
        playerId: player.id,
        songRank: 5,
        answer: "Because the record label went bankrupt",
      }),
      bindings,
      createExecutionContext(),
    );

    expect(res.status).toBe(201);
    const body = (await res.json()) as SubmitAnswerResponse;
    expect(body.isCorrect).toBe(false);
    expect(body.matchMethod).toBe("none");
    expect(body.pointsAwarded).toBe(0);
    expect(body.officialAnswer).toBe(song.answer);
    expect(body.playerTotals.totalPoints).toBe(0);
    expect(runSpy).toHaveBeenCalledTimes(1);
  });

  it(
    "falls back cleanly to Stage 1 result on AI error, malformed output, timeout, and missing AI binding",
    { timeout: 10000 },
    async () => {
      const song = songByRank(1993);
      const activeTime = new Date((song.estimatedStartUtc + 20) * 1000);
      const app = createApp({ now: () => activeTime });

      const failureCases: Array<{
        label: string;
        ai: AiJudgeBinding | undefined;
        expectedCalls?: number;
      }> = [
        {
          label: "thrown async rejection",
          ai: {
            run: vi.fn<AiJudgeBinding["run"]>(async () => {
              throw new Error("Workers AI 503");
            }),
          },
          expectedCalls: 1,
        },
        {
          label: "synchronous throw",
          ai: {
            run: vi.fn<AiJudgeBinding["run"]>(() => {
              throw new Error("Sync binding error");
            }),
          },
          expectedCalls: 1,
        },
        {
          label: "malformed non-JSON string",
          ai: {
            run: vi.fn<AiJudgeBinding["run"]>(async () => ({
              response: "Yes, looks right to me!",
            })),
          },
          expectedCalls: 1,
        },
        {
          label: "non-boolean correct field",
          ai: {
            run: vi.fn<AiJudgeBinding["run"]>(async () => ({
              response: '{"correct": "yes"}',
            })),
          },
          expectedCalls: 1,
        },
        {
          label: "missing AI binding",
          ai: undefined,
        },
        {
          label: "hung promise timeout",
          ai: {
            run: vi.fn<AiJudgeBinding["run"]>(() => new Promise(() => {})),
          },
          expectedCalls: 1,
        },
      ];

      for (const tc of failureCases) {
        const bindings = createEnvWithAi(tc.ai);
        const player = await createTestPlayer(app, bindings, tc.label);

        const res = await app.request(
          "/api/answers",
          postJson({
            playerId: player.id,
            songRank: 1993,
            answer: "A kid dealing with dark thoughts about violence",
          }),
          bindings,
          createExecutionContext(),
        );

        expect(res.status, tc.label).toBe(201);
        const body = (await res.json()) as SubmitAnswerResponse;
        expect(body.isCorrect, tc.label).toBe(false);
        expect(body.matchMethod, tc.label).toBe("none");
        expect(body.pointsAwarded, tc.label).toBe(0);
        expect(body.officialAnswer, tc.label).toBe(song.answer);

        if (tc.ai && tc.expectedCalls !== undefined) {
          expect(tc.ai.run, tc.label).toHaveBeenCalledTimes(tc.expectedCalls);
        }
      }
    },
  );

  it("does not invoke Workers AI for short submissions (<2 non-whitespace chars)", async () => {
    const song = songByRank(1993);
    const activeTime = new Date((song.estimatedStartUtc + 20) * 1000);
    const runSpy = vi.fn<AiJudgeBinding["run"]>(async () => ({
      response: '{"correct": true}',
    }));
    const bindings = createEnvWithAi({ run: runSpy });
    const app = createApp({ now: () => activeTime });

    for (const shortAnswer of ["x", "a ", "  z  "]) {
      const player = await createTestPlayer(app, bindings, `Short-${shortAnswer.trim()}`);
      const res = await app.request(
        "/api/answers",
        postJson({
          playerId: player.id,
          songRank: 1993,
          answer: shortAnswer,
        }),
        bindings,
        createExecutionContext(),
      );

      expect(res.status).toBe(201);
      const body = (await res.json()) as SubmitAnswerResponse;
      expect(body.isCorrect).toBe(false);
      expect(body.matchMethod).toBe("none");
      expect(body.pointsAwarded).toBe(0);
    }

    expect(runSpy).toHaveBeenCalledTimes(0);
  });

  it("does not invoke Workers AI when Stage 1 deterministic grading accepts the answer", async () => {
    const song = songByRank(1993);
    const activeTime = new Date((song.estimatedStartUtc + 20) * 1000);
    const runSpy = vi.fn<AiJudgeBinding["run"]>(async () => ({
      response: '{"correct": false}',
    }));
    const bindings = createEnvWithAi({ run: runSpy });
    const app = createApp({ now: () => activeTime });

    const stage1Answers = [
      {
        label: "exact",
        answer: "A troubled youth's homicidal thoughts / a school shooting",
        expectedMethod: "exact",
      },
      {
        label: "variant",
        answer: "school shooting",
        expectedMethod: "variant",
      },
      {
        label: "fuzzy",
        answer: "schol shooting",
        expectedMethod: "fuzzy",
      },
    ];

    for (const tc of stage1Answers) {
      const player = await createTestPlayer(app, bindings, `Stage1-${tc.label}`);
      const res = await app.request(
        "/api/answers",
        postJson({
          playerId: player.id,
          songRank: 1993,
          answer: tc.answer,
        }),
        bindings,
        createExecutionContext(),
      );

      expect(res.status, tc.label).toBe(201);
      const body = (await res.json()) as SubmitAnswerResponse;
      expect(body.isCorrect, tc.label).toBe(true);
      expect(body.matchMethod, tc.label).toBe(tc.expectedMethod);
      expect(body.pointsAwarded, tc.label).toBe(1);
    }

    expect(runSpy).toHaveBeenCalledTimes(0);
  });
});
