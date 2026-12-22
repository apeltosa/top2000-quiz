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
import { gradeAnswer } from "../src/worker/services/grader.ts";
import type { AppBindings } from "../src/worker/types.ts";
import { applyTestMigrations, seedSongs } from "./helpers/test-db.ts";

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
  displayName = "DutchPlayer",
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

describe("Dutch language support (on-demand AI translation & bilingual grading)", () => {
  beforeEach(async () => {
    await applyTestMigrations(env.DB);
    await env.DB.prepare("DELETE FROM song_translations").run();
    await seedSongs(SCHEDULED_SONGS, env.DB);
  });

  it("translates trivia via Workers AI once, caches in song_translations, and never leaks officialAnswer before attempt", async () => {
    const song = songByRank(2000);
    const activeTime = new Date((song.estimatedStartUtc + 15) * 1000);
    const nlQuestion =
      'Welk orkestinstrument speelt de opvallende solo in "Touch Me" van The Doors?';
    const nlAnswer = "Saxofoon (gespeeld door Curtis Amy)";

    const runSpy = vi.fn<AiJudgeBinding["run"]>(async () => ({
      response: JSON.stringify({ question: nlQuestion, answer: nlAnswer }),
    }));
    const bindings = createEnvWithAi({ run: runSpy });
    const app = createApp({ now: () => activeTime });

    // First request in Dutch calls Workers AI and caches in D1
    const res1 = await app.request(
      `/api/current?lang=nl&at=${song.estimatedStartUtc + 15}`,
      undefined,
      bindings,
      createExecutionContext(),
    );
    expect(res1.status).toBe(200);
    const body1 = (await res1.json()) as CurrentSongResponse;
    expect(body1.status).toBe("playing");
    expect(body1.song?.question).toBe(nlQuestion);
    expect(body1.song?.officialAnswer).toBeUndefined();
    expect("officialAnswer" in (body1.song ?? {})).toBe(false);
    const raw1 = JSON.stringify(body1);
    expect(raw1).not.toContain("Saxophone");
    expect(raw1).not.toContain("Saxofoon");
    expect(raw1).not.toContain("Curtis Amy");
    expect(runSpy).toHaveBeenCalledTimes(1);

    // Second request hits D1 cache with zero extra AI calls
    const res2 = await app.request(
      `/api/current?lang=nl&at=${song.estimatedStartUtc + 20}`,
      undefined,
      bindings,
      createExecutionContext(),
    );
    expect(res2.status).toBe(200);
    const body2 = (await res2.json()) as CurrentSongResponse;
    expect(body2.song?.question).toBe(nlQuestion);
    expect(body2.song?.officialAnswer).toBeUndefined();
    expect(runSpy).toHaveBeenCalledTimes(1);

    // English request continues returning English question with no AI calls
    const resEn = await app.request(
      `/api/current?lang=en&at=${song.estimatedStartUtc + 25}`,
      undefined,
      bindings,
      createExecutionContext(),
    );
    expect(resEn.status).toBe(200);
    const bodyEn = (await resEn.json()) as CurrentSongResponse;
    expect(bodyEn.song?.question).toBe(song.question);
    expect(runSpy).toHaveBeenCalledTimes(1);
  });

  it("falls back cleanly to English on AI error, timeout, malformed JSON, or missing AI binding", { timeout: 10000 }, async () => {
    const song = songByRank(1996);
    const activeTime = new Date((song.estimatedStartUtc + 15) * 1000);
    const app = createApp({ now: () => activeTime });

    const cases: Array<{ label: string; ai: AiJudgeBinding | undefined }> = [
      {
        label: "async error",
        ai: {
          run: vi.fn<AiJudgeBinding["run"]>(async () => {
            throw new Error("Workers AI unavailable");
          }),
        },
      },
      {
        label: "malformed JSON",
        ai: {
          run: vi.fn<AiJudgeBinding["run"]>(async () => ({
            response: "Not JSON at all",
          })),
        },
      },
      {
        label: "missing answer field",
        ai: {
          run: vi.fn<AiJudgeBinding["run"]>(async () => ({
            response: '{"question": "Alleen een vraag"}',
          })),
        },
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
      },
    ];

    for (const tc of cases) {
      const bindings = createEnvWithAi(tc.ai);
      const res = await app.request(
        `/api/current?lang=nl&at=${song.estimatedStartUtc + 15}`,
        undefined,
        bindings,
        createExecutionContext(),
      );
      expect(res.status, tc.label).toBe(200);
      const body = (await res.json()) as CurrentSongResponse;
      expect(body.song?.question, tc.label).toBe(song.question);
      expect(body.song?.officialAnswer, tc.label).toBeUndefined();
    }
  });

  it("supports preview mode in Dutch and reveals Dutch officialAnswer after attempt", async () => {
    const song = songByRank(2000);
    const nlQuestion =
      'Welk orkestinstrument speelt de opvallende solo in "Touch Me" van The Doors?';
    const nlAnswer = "Saxofoon (gespeeld door Curtis Amy)";
    const runSpy = vi.fn<AiJudgeBinding["run"]>(async () => ({
      response: JSON.stringify({ question: nlQuestion, answer: nlAnswer }),
    }));
    const bindings = createEnvWithAi({ run: runSpy });
    const app = createApp();
    const player = await createTestPlayer(app, bindings, "PreviewNL");

    // Before attempt: Dutch question, no answer leaked
    const beforeRes = await app.request(
      `/api/current?demo=1&rank=2000&lang=nl&playerId=${player.id}`,
      undefined,
      bindings,
      createExecutionContext(),
    );
    expect(beforeRes.status).toBe(200);
    const beforeBody = (await beforeRes.json()) as CurrentSongResponse;
    expect(beforeBody.source).toBe("preview");
    expect(beforeBody.song?.question).toBe(nlQuestion);
    expect(beforeBody.song?.officialAnswer).toBeUndefined();

    // Submit Dutch answer in demo mode
    const submitRes = await app.request(
      "/api/answers",
      postJson({
        playerId: player.id,
        songRank: 2000,
        answer: "saxofoon",
        isDemo: true,
        lang: "nl",
      }),
      bindings,
      createExecutionContext(),
    );
    expect(submitRes.status).toBe(201);
    const submitBody = (await submitRes.json()) as SubmitAnswerResponse;
    expect(submitBody.isCorrect).toBe(true);
    expect(submitBody.matchMethod).toBe("variant");
    expect(submitBody.officialAnswer).toBe(nlAnswer);
    expect(submitBody.pointsAwarded).toBe(2);

    // After attempt: Dutch officialAnswer is revealed
    const afterRes = await app.request(
      `/api/current?demo=1&rank=2000&lang=nl&playerId=${player.id}`,
      undefined,
      bindings,
      createExecutionContext(),
    );
    expect(afterRes.status).toBe(200);
    const afterBody = (await afterRes.json()) as CurrentSongResponse;
    expect(afterBody.song?.officialAnswer).toBe(nlAnswer);
    expect(runSpy).toHaveBeenCalledTimes(1);
  });

  it("rejects invalid lang query parameter and request body field with 400", async () => {
    const bindings = createEnvWithAi(undefined);
    const app = createApp();
    const player = await createTestPlayer(app, bindings, "BadLang");

    const currentRes = await app.request(
      "/api/current?lang=fr",
      undefined,
      bindings,
      createExecutionContext(),
    );
    expect(currentRes.status).toBe(400);

    const submitRes = await app.request(
      "/api/answers",
      postJson({
        playerId: player.id,
        songRank: 2000,
        answer: "saxophone",
        isDemo: true,
        lang: "de",
      }),
      bindings,
      createExecutionContext(),
    );
    expect(submitRes.status).toBe(400);
  });

  it("accepts both Dutch and English answers when submitting in Dutch and passes officialAnswerNl to AI judge on miss", async () => {
    const song = songByRank(1996);
    const activeTime = new Date((song.estimatedStartUtc + 15) * 1000);
    const nlQuestion =
      'Uit welk land komt de rockband Diesel, die een US Top 40-hit had met "Sausolito Summernight"?';
    const nlAnswer = "Nederland";

    // Pre-seed Dutch translation cache
    await env.DB.prepare(
      `INSERT INTO song_translations (song_rank, lang, question, answer, translated_at)
       VALUES (?1, 'nl', ?2, ?3, ?4)`,
    )
      .bind(song.rank, nlQuestion, nlAnswer, song.estimatedStartUtc)
      .run();

    const judgeSpy = vi.fn<AiJudgeBinding["run"]>(async () => ({
      response: '{"correct": true}',
    }));
    const bindings = createEnvWithAi({ run: judgeSpy });
    const app = createApp({ now: () => activeTime });

    // 1. Dutch exact answer accepted via Stage 1 (no AI call)
    const nlPlayer = await createTestPlayer(app, bindings, "Jan");
    const nlRes = await app.request(
      "/api/answers",
      postJson({
        playerId: nlPlayer.id,
        songRank: 1996,
        answer: "Nederland",
        lang: "nl",
      }),
      bindings,
      createExecutionContext(),
    );
    expect(nlRes.status).toBe(201);
    const nlBody = (await nlRes.json()) as SubmitAnswerResponse;
    expect(nlBody.isCorrect).toBe(true);
    expect(nlBody.officialAnswer).toBe("Nederland");
    expect(judgeSpy).toHaveBeenCalledTimes(0);

    // 2. English answer still accepted when playing in Dutch (no AI call)
    const enPlayer = await createTestPlayer(app, bindings, "Anna");
    const enRes = await app.request(
      "/api/answers",
      postJson({
        playerId: enPlayer.id,
        songRank: 1996,
        answer: "The Netherlands",
        lang: "nl",
      }),
      bindings,
      createExecutionContext(),
    );
    expect(enRes.status).toBe(201);
    const enBody = (await enRes.json()) as SubmitAnswerResponse;
    expect(enBody.isCorrect).toBe(true);
    expect(enBody.officialAnswer).toBe("Nederland");
    expect(judgeSpy).toHaveBeenCalledTimes(0);

    // 3. Paraphrase triggers Stage 2 AI judge with officialAnswerNl included
    const aiPlayer = await createTestPlayer(app, bindings, "Piet");
    const aiRes = await app.request(
      "/api/answers",
      postJson({
        playerId: aiPlayer.id,
        songRank: 1996,
        answer: "Holland / de lage landen",
        lang: "nl",
      }),
      bindings,
      createExecutionContext(),
    );
    expect(aiRes.status).toBe(201);
    const aiBody = (await aiRes.json()) as SubmitAnswerResponse;
    expect(aiBody.isCorrect).toBe(true);
    expect(aiBody.matchMethod).toBe("ai");
    expect(aiBody.officialAnswer).toBe("Nederland");
    expect(judgeSpy).toHaveBeenCalledTimes(1);
    const userPrompt = judgeSpy.mock.calls[0]?.[1].messages[1]?.content ?? "";
    expect(userPrompt).toContain("Official answer: The Netherlands");
    expect(userPrompt).toContain("Official answer (Dutch): Nederland");
  });

  it("grades Dutch number words, een article vs één dag, parenthetical prefixes, and Dutch stopwords accurately", () => {
    // Dutch number words & units
    expect(gradeAnswer("2", "Twee dagen")).toEqual({
      isCorrect: true,
      matchMethod: "variant",
    });
    expect(gradeAnswer("twee", "2 dagen")).toEqual({
      isCorrect: true,
      matchMethod: "variant",
    });
    expect(gradeAnswer("1", "één dag")).toEqual({
      isCorrect: true,
      matchMethod: "variant",
    });
    expect(gradeAnswer("één", "1 dag")).toEqual({
      isCorrect: true,
      matchMethod: "variant",
    });
    expect(gradeAnswer("1", "een dag")).toEqual({
      isCorrect: true,
      matchMethod: "variant",
    });

    // Leading article "een" must still be stripped for non-unit phrases
    expect(gradeAnswer("een school shooting", "school shooting")).toEqual({
      isCorrect: true,
      matchMethod: "exact",
    });

    // Dutch parenthetical prefixes
    expect(
      gradeAnswer("Curtis Amy", "Saxofoon (gespeeld door Curtis Amy)"),
    ).toEqual({
      isCorrect: true,
      matchMethod: "variant",
    });
    expect(
      gradeAnswer("rood", "Karmozijn (ook bekend als rood)"),
    ).toEqual({
      isCorrect: true,
      matchMethod: "variant",
    });

    // Dutch generic words should not match as significant partial tokens
    expect(
      gradeAnswer("nederlandse", "Nederlandse zangeres Anouk"),
    ).toEqual({
      isCorrect: false,
      matchMethod: "none",
    });
    expect(
      gradeAnswer("eerste", "Eerste album"),
    ).toEqual({
      isCorrect: false,
      matchMethod: "none",
    });
  });
});
