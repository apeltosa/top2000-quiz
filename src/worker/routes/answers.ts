import { Hono } from "hono";
import {
  ANSWER_GRACE_PERIOD_SEC,
  LIVE_CACHE_TTL_SEC,
  MAX_ANSWER_LENGTH,
  MAX_PLAYER_ID_LENGTH,
  SPEED_BONUS_WINDOW_SEC,
} from "../../shared/constants.ts";
import {
  calculatePointsAwarded,
  isDoublePointsTime,
} from "../../shared/double-points.ts";
import { isRecord } from "../../shared/guards.ts";
import type {
  Difficulty,
  Language,
  PlayerTotals,
  Points,
  SubmitAnswerResponse,
} from "../../shared/types.ts";
import { gradeAnswer } from "../services/grader.ts";
import {
  isEligibleForAiJudge,
  judgeAnswerWithAi,
} from "../services/ai-judge.ts";
import { isLiveCacheMatchedForSong } from "../services/live-feed.ts";
import { getSongTranslation } from "../services/translations.ts";
import type { AppBindings, AppDeps } from "../types.ts";

export { ANSWER_GRACE_PERIOD_SEC };

interface SongGradingRow {
  rank: number;
  estimated_start_utc: number;
  estimated_end_utc: number;
  difficulty: Difficulty;
  points: Points;
  question: string;
  answer: string;
}

interface TotalsRow {
  total_points: number;
  correct_count: number;
  answered_count: number;
  easy_count: number;
  medium_count: number;
  hard_count: number;
  last_correct_at: number | null;
}

interface ParsedSubmitBody {
  playerId: string;
  songRank: number;
  answer: string;
  isDemo: boolean;
  doublePointsPreview: boolean;
  lang: Language;
}

async function parseSubmitBody(req: {
  json: () => Promise<unknown>;
}): Promise<
  { ok: true; data: ParsedSubmitBody } | { ok: false; error: string; code?: string }
> {
  let payload: unknown;
  try {
    payload = await req.json();
  } catch {
    return { ok: false, error: "Invalid JSON body" };
  }

  if (!isRecord(payload)) {
    return { ok: false, error: "Request body must be a JSON object" };
  }

  const record = payload;

  if (typeof record.playerId !== "string" || record.playerId.trim() === "") {
    return { ok: false, error: "playerId is required" };
  }

  const playerId = record.playerId.trim();
  if (playerId.length > MAX_PLAYER_ID_LENGTH) {
    return {
      ok: false,
      error: `playerId must be ${MAX_PLAYER_ID_LENGTH} characters or fewer`,
    };
  }

  if (
    typeof record.songRank !== "number" ||
    !Number.isInteger(record.songRank) ||
    record.songRank < 1
  ) {
    return { ok: false, error: "songRank must be a positive integer" };
  }

  if (typeof record.answer !== "string" || record.answer.trim() === "") {
    return {
      ok: false,
      error: "Answer cannot be empty",
      code: "ANSWER_EMPTY",
    };
  }

  const answer = record.answer.trim();
  if (answer.length > MAX_ANSWER_LENGTH) {
    return {
      ok: false,
      error: `Answer must be ${MAX_ANSWER_LENGTH} characters or fewer`,
      code: "ANSWER_TOO_LONG",
    };
  }

  let isDemo = false;
  if (record.isDemo !== undefined) {
    if (typeof record.isDemo !== "boolean") {
      return { ok: false, error: "isDemo must be a boolean" };
    }
    isDemo = record.isDemo;
  }

  let doublePointsPreview = false;
  if (record.doublePointsPreview !== undefined) {
    if (typeof record.doublePointsPreview !== "boolean") {
      return { ok: false, error: "doublePointsPreview must be a boolean" };
    }
    doublePointsPreview = record.doublePointsPreview;
  }

  let lang: Language = "en";
  if (record.lang !== undefined) {
    if (typeof record.lang !== "string") {
      return { ok: false, error: "lang must be en or nl" };
    }
    const normalizedLang = record.lang.trim().toLowerCase();
    if (normalizedLang === "en" || normalizedLang === "nl") {
      lang = normalizedLang;
    } else {
      return { ok: false, error: "lang must be en or nl" };
    }
  }

  return {
    ok: true,
    data: {
      playerId,
      songRank: record.songRank,
      answer,
      isDemo,
      doublePointsPreview,
      lang,
    },
  };
}

function isUniqueConstraintError(err: unknown): boolean {
  if (!(err instanceof Error)) {
    return false;
  }
  return /unique constraint failed/i.test(err.message);
}

async function loadPlayerTotals(
  db: D1Database,
  playerId: string,
  isDemoInt: 0 | 1,
): Promise<PlayerTotals> {
  const row = await db
    .prepare(
      `SELECT
         COALESCE(SUM(a.points_awarded), 0) AS total_points,
         COALESCE(SUM(CASE WHEN a.is_correct = 1 THEN 1 ELSE 0 END), 0) AS correct_count,
         COUNT(a.id) AS answered_count,
         COALESCE(SUM(CASE WHEN a.is_correct = 1 AND s.difficulty = 'Easy' THEN 1 ELSE 0 END), 0) AS easy_count,
         COALESCE(SUM(CASE WHEN a.is_correct = 1 AND s.difficulty = 'Medium' THEN 1 ELSE 0 END), 0) AS medium_count,
         COALESCE(SUM(CASE WHEN a.is_correct = 1 AND s.difficulty = 'Hard' THEN 1 ELSE 0 END), 0) AS hard_count,
         MAX(CASE WHEN a.is_correct = 1 THEN a.submitted_at ELSE NULL END) AS last_correct_at
       FROM answers a
       INNER JOIN songs s ON s.rank = a.song_rank
       WHERE a.player_id = ?1 AND a.is_demo = ?2`,
    )
    .bind(playerId, isDemoInt)
    .first<TotalsRow>();

  return {
    totalPoints: row?.total_points ?? 0,
    correctCount: row?.correct_count ?? 0,
    answeredCount: row?.answered_count ?? 0,
    easyCount: row?.easy_count ?? 0,
    mediumCount: row?.medium_count ?? 0,
    hardCount: row?.hard_count ?? 0,
    lastCorrectAt: row?.last_correct_at ?? null,
  };
}

export function createAnswersRoute(deps: AppDeps = {}) {
  const now = deps.now ?? (() => new Date());
  const route = new Hono<{ Bindings: AppBindings }>();

  route.post("/", async (c) => {
    const parsed = await parseSubmitBody(c.req);
    if (!parsed.ok) {
      return c.json(
        parsed.code
          ? { error: parsed.error, code: parsed.code }
          : { error: parsed.error },
        400,
      );
    }

    const { playerId, songRank, answer, isDemo, doublePointsPreview, lang } =
      parsed.data;
    const isDemoInt: 0 | 1 = isDemo ? 1 : 0;
    const submittedAt = Math.floor(now().getTime() / 1000);
    const db = c.env.DB;

    const player = await db
      .prepare("SELECT id FROM players WHERE id = ?1")
      .bind(playerId)
      .first<{ id: string }>();

    if (!player) {
      return c.json(
        { error: "Player not found", code: "PLAYER_NOT_FOUND" },
        404,
      );
    }

    const song = await db
      .prepare(
        `SELECT rank, estimated_start_utc, estimated_end_utc, difficulty, points, question, answer
         FROM songs
         WHERE rank = ?1`,
      )
      .bind(songRank)
      .first<SongGradingRow>();

    if (!song) {
      return c.json({ error: "Song not found", code: "SONG_NOT_FOUND" }, 404);
    }

    const existing = await db
      .prepare(
        `SELECT id FROM answers
         WHERE player_id = ?1 AND song_rank = ?2 AND is_demo = ?3
         LIMIT 1`,
      )
      .bind(playerId, songRank, isDemoInt)
      .first<{ id: number }>();

    if (existing) {
      return c.json(
        {
          error: "You have already submitted an answer for this song",
          code: "ALREADY_SUBMITTED",
        },
        409,
      );
    }

    if (!isDemo) {
      const matchedLive = await isLiveCacheMatchedForSong(
        db,
        songRank,
        submittedAt,
        LIVE_CACHE_TTL_SEC + ANSWER_GRACE_PERIOD_SEC,
      );
      if (!matchedLive) {
        if (submittedAt < song.estimated_start_utc) {
          return c.json(
            {
              error: "This song has not started yet",
              code: "SONG_NOT_STARTED",
            },
            409,
          );
        }
        if (submittedAt > song.estimated_end_utc + ANSWER_GRACE_PERIOD_SEC) {
          return c.json(
            {
              error: "Submission window for this song has closed",
              code: "SUBMISSION_WINDOW_CLOSED",
            },
            409,
          );
        }
      }
    }

    const nlTranslation = await getSongTranslation(db, song.rank, "nl");

    const stage1En = gradeAnswer(answer, song.answer);
    let isCorrect = stage1En.isCorrect;
    let matchMethod: SubmitAnswerResponse["matchMethod"] = stage1En.matchMethod;

    if (!isCorrect && nlTranslation) {
      const stage1Nl = gradeAnswer(answer, nlTranslation.answer);
      if (stage1Nl.isCorrect) {
        isCorrect = true;
        matchMethod = stage1Nl.matchMethod;
      }
    }

    if (!isCorrect && isEligibleForAiJudge(answer)) {
      const aiAccepted = await judgeAnswerWithAi(c.env.AI, {
        question: song.question,
        officialAnswer: song.answer,
        ...(nlTranslation ? { officialAnswerNl: nlTranslation.answer } : {}),
        playerAnswer: answer,
      });
      if (aiAccepted) {
        isCorrect = true;
        matchMethod = "ai";
      }
    }

    const officialAnswer =
      lang === "nl" && nlTranslation ? nlTranslation.answer : song.answer;

    const isCorrectInt = isCorrect ? 1 : 0;
    let speedBonus = false;
    if (!isDemo && isCorrect) {
      const viewRow = await db
        .prepare(
          `SELECT first_shown_at FROM question_views
           WHERE player_id = ?1 AND song_rank = ?2
           LIMIT 1`,
        )
        .bind(playerId, songRank)
        .first<{ first_shown_at: number }>();

      if (viewRow !== null) {
        const elapsedSec = submittedAt - viewRow.first_shown_at;
        speedBonus = elapsedSec >= 0 && elapsedSec <= SPEED_BONUS_WINDOW_SEC;
      }
    }
    const speedBonusInt = speedBonus ? 1 : 0;
    const isDoubleDayActive = isDemo
      ? isDoublePointsTime(submittedAt) || doublePointsPreview
      : isDoublePointsTime(submittedAt);
    const doublePoints = isCorrect && isDoubleDayActive;
    const pointsAwarded = calculatePointsAwarded({
      basePoints: song.points,
      isCorrect,
      doublePoints,
      speedBonus,
    });

    try {
      await db
        .prepare(
          `INSERT INTO answers (
             player_id, song_rank, submitted_text,
             is_correct, points_awarded, speed_bonus, match_method,
             is_demo, submitted_at
           ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)`,
        )
        .bind(
          playerId,
          songRank,
          answer,
          isCorrectInt,
          pointsAwarded,
          speedBonusInt,
          matchMethod,
          isDemoInt,
          submittedAt,
        )
        .run();
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        return c.json(
          {
            error: "You have already submitted an answer for this song",
            code: "ALREADY_SUBMITTED",
          },
          409,
        );
      }
      throw err;
    }

    const playerTotals = await loadPlayerTotals(db, playerId, isDemoInt);

    const response: SubmitAnswerResponse = {
      isCorrect,
      pointsAwarded,
      speedBonus,
      doublePoints,
      officialAnswer,
      matchMethod,
      submittedAt,
      playerTotals,
    };
    return c.json(response, 201);
  });

  return route;
}
