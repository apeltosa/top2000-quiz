import { Hono } from "hono";
import {
  MAX_RANK,
  MAX_SONG_DURATION_SEC,
  MIN_RANK,
} from "../../shared/constants.ts";
import {
  inferDoublePointsFromAttempt,
  isDoublePointsTime,
} from "../../shared/double-points.ts";
import type {
  CurrentSongResponse,
  CurrentSource,
  Difficulty,
  Language,
  LiveMeta,
  MatchMethod,
  PlayerAttempt,
  Points,
  PublicSong,
  UpcomingSong,
} from "../../shared/types.ts";
import type { AppBindings, AppDeps } from "../types.ts";
import { LIVE_CACHE_TTL_SEC, resolveLiveSong } from "../services/live-feed.ts";
import { getSongTranslation } from "../services/translations.ts";
import { parseDemoParam, parseLangParam } from "../utils/params.ts";

interface SongRow {
  rank: number;
  artist: string;
  title: string;
  year: number;
  date_cet: string;
  time_slot_cet: string;
  date_eet: string;
  time_slot_eet: string;
  slot_start_utc: number;
  slot_end_utc: number;
  duration_sec: number;
  estimated_start_utc: number;
  estimated_end_utc: number;
  difficulty: Difficulty;
  points: Points;
  question: string;
}

interface UpcomingSongRow {
  rank: number;
  artist: string;
  title: string;
  year: number;
  date_cet: string;
  time_slot_cet: string;
  estimated_start_utc: number;
  difficulty: Difficulty;
  points: Points;
}

interface AttemptRow {
  submitted_text: string;
  is_correct: number;
  points_awarded: number;
  speed_bonus: number;
  match_method: MatchMethod;
  submitted_at: number;
}

interface BroadcastBoundsRow {
  start_utc: number | null;
  end_utc: number | null;
}

const PUBLIC_SONG_COLUMNS = `
  rank, artist, title, year,
  date_cet, time_slot_cet, date_eet, time_slot_eet,
  slot_start_utc, slot_end_utc, duration_sec,
  estimated_start_utc, estimated_end_utc,
  difficulty, points, question
`;

const UPCOMING_SONG_COLUMNS = `
  rank, artist, title, year,
  date_cet, time_slot_cet,
  estimated_start_utc, difficulty, points
`;

function toPublicSong(row: SongRow): PublicSong {
  return {
    rank: row.rank,
    artist: row.artist,
    title: row.title,
    year: row.year,
    dateCet: row.date_cet,
    timeSlotCet: row.time_slot_cet,
    dateEet: row.date_eet,
    timeSlotEet: row.time_slot_eet,
    slotStartUtc: row.slot_start_utc,
    slotEndUtc: row.slot_end_utc,
    durationSec: row.duration_sec,
    estimatedStartUtc: row.estimated_start_utc,
    estimatedEndUtc: row.estimated_end_utc,
    difficulty: row.difficulty,
    points: row.points,
    question: row.question,
  };
}

function toUpcomingSong(row: UpcomingSongRow): UpcomingSong {
  return {
    rank: row.rank,
    artist: row.artist,
    title: row.title,
    year: row.year,
    dateCet: row.date_cet,
    timeSlotCet: row.time_slot_cet,
    estimatedStartUtc: row.estimated_start_utc,
    difficulty: row.difficulty,
    points: row.points,
  };
}

async function lookupAttempt(
  db: D1Database,
  playerId: string | null,
  songRank: number,
  isDemoInt: 0 | 1,
): Promise<{ attempt: PlayerAttempt | null; officialAnswer: string | null }> {
  if (!playerId) {
    return { attempt: null, officialAnswer: null };
  }

  const row = await db
    .prepare(
      `SELECT
         a.submitted_text,
         a.is_correct,
         a.points_awarded,
         a.speed_bonus,
         a.match_method,
         a.submitted_at,
         s.points AS song_points,
         s.answer AS official_answer
       FROM answers a
       INNER JOIN songs s ON s.rank = a.song_rank
       WHERE a.player_id = ?1 AND a.song_rank = ?2 AND a.is_demo = ?3
       LIMIT 1`,
    )
    .bind(playerId, songRank, isDemoInt)
    .first<AttemptRow & { song_points: Points; official_answer: string }>();

  if (!row) {
    return { attempt: null, officialAnswer: null };
  }

  const isCorrect = row.is_correct === 1;
  const speedBonus = row.speed_bonus === 1;

  return {
    attempt: {
      submittedText: row.submitted_text,
      isCorrect,
      pointsAwarded: row.points_awarded,
      speedBonus,
      doublePoints: inferDoublePointsFromAttempt({
        basePoints: row.song_points,
        isCorrect,
        pointsAwarded: row.points_awarded,
        speedBonus,
      }),
      matchMethod: row.match_method,
      submittedAt: row.submitted_at,
    },
    officialAnswer: row.official_answer,
  };
}

async function recordAndGetQuestionShownAt(
  db: D1Database,
  playerId: string,
  songRank: number,
  nowSec: number,
): Promise<number | null> {
  const existing = await db
    .prepare(
      `SELECT first_shown_at FROM question_views
       WHERE player_id = ?1 AND song_rank = ?2
       LIMIT 1`,
    )
    .bind(playerId, songRank)
    .first<{ first_shown_at: number }>();

  if (existing) {
    return existing.first_shown_at;
  }

  const [, selectResult] = await db.batch([
    db
      .prepare(
        `INSERT OR IGNORE INTO question_views (player_id, song_rank, first_shown_at)
         SELECT p.id, ?2, ?3 FROM players p WHERE p.id = ?1`,
      )
      .bind(playerId, songRank, nowSec),
    db
      .prepare(
        `SELECT first_shown_at FROM question_views
         WHERE player_id = ?1 AND song_rank = ?2
         LIMIT 1`,
      )
      .bind(playerId, songRank),
  ]);

  const rows = selectResult?.results as Array<{ first_shown_at: number }> | undefined;
  return rows?.[0]?.first_shown_at ?? null;
}

function parseAtParam(
  raw: string | undefined,
  now: () => Date,
): { ok: true; epochSec: number } | { ok: false; error: string } {
  if (!raw || raw.trim() === "") {
    return { ok: true, epochSec: Math.floor(now().getTime() / 1000) };
  }

  const trimmed = raw.trim();
  if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
    const num = Number(trimmed);
    if (!Number.isFinite(num)) {
      return { ok: false, error: "Invalid 'at' timestamp" };
    }
    return { ok: true, epochSec: Math.floor(num) };
  }

  const parsedMs = Date.parse(trimmed);
  if (Number.isNaN(parsedMs)) {
    return { ok: false, error: "Invalid 'at' timestamp" };
  }

  return { ok: true, epochSec: Math.floor(parsedMs / 1000) };
}

async function buildPlayingResponse(params: {
  db: D1Database;
  lang: Language;
  row: SongRow;
  upcomingRow: UpcomingSongRow | null;
  source: CurrentSource;
  isDemoInt: 0 | 1;
  playerId: string | null;
  recordView: boolean;
  serverTimeUtc: number;
  broadcastStartUtc: number | null;
  broadcastEndUtc: number | null;
  nextEventUtc: number | null;
  liveMeta?: LiveMeta;
}): Promise<CurrentSongResponse> {
  const { attempt, officialAnswer } = await lookupAttempt(
    params.db,
    params.playerId,
    params.row.rank,
    params.isDemoInt,
  );
  const questionShownAt =
    params.recordView && params.playerId !== null
      ? await recordAndGetQuestionShownAt(
          params.db,
          params.playerId,
          params.row.rank,
          params.serverTimeUtc,
        )
      : null;
  const song = toPublicSong(params.row);
  let resolvedAnswer = officialAnswer;

  if (params.lang === "nl") {
    const translation = await getSongTranslation(
      params.db,
      params.row.rank,
      params.lang,
    );
    if (translation) {
      song.question = translation.question;
      resolvedAnswer = translation.answer;
    }
  }

  // Never expose officialAnswer (English or Dutch) unless the player already attempted this song.
  if (attempt !== null && resolvedAnswer !== null) {
    song.officialAnswer = resolvedAnswer;
  }

  return {
    status: "playing",
    source: params.source,
    serverTimeUtc: params.serverTimeUtc,
    broadcastStartUtc: params.broadcastStartUtc,
    broadcastEndUtc: params.broadcastEndUtc,
    isDoublePointsDay: isDoublePointsTime(params.serverTimeUtc),
    song,
    upcomingSong: params.upcomingRow
      ? toUpcomingSong(params.upcomingRow)
      : null,
    nextEventUtc: params.nextEventUtc,
    attempt,
    questionShownAt,
    ...(params.liveMeta ? { liveMeta: params.liveMeta } : {}),
  };
}

function parsePreviewRankParam(
  raw: string | undefined,
): { ok: true; rank: number } | { ok: false; error: string } {
  if (raw === undefined || raw.trim() === "") {
    return { ok: true, rank: MAX_RANK };
  }
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    return { ok: false, error: `rank must be an integer between ${MIN_RANK} and ${MAX_RANK}` };
  }
  const rank = Number(trimmed);
  if (!Number.isSafeInteger(rank) || rank < MIN_RANK || rank > MAX_RANK) {
    return { ok: false, error: `rank must be an integer between ${MIN_RANK} and ${MAX_RANK}` };
  }
  return { ok: true, rank };
}

export function createCurrentRoute(deps: AppDeps = {}) {
  const now = deps.now ?? (() => new Date());
  const route = new Hono<{ Bindings: AppBindings }>();
  let cachedBounds: { startUtc: number; endUtc: number } | null = null;

  route.get("/", async (c) => {
    c.header("Cache-Control", "no-store");

    const parsedDemo = parseDemoParam(c.req.query("demo"));
    if (!parsedDemo.ok) {
      return c.json({ error: parsedDemo.error }, 400);
    }

    const parsedLang = parseLangParam(c.req.query("lang"));
    if (!parsedLang.ok) {
      return c.json({ error: parsedLang.error }, 400);
    }
    const lang = parsedLang.lang;

    const rawAt = c.req.query("at");
    const hasExplicitAt = Boolean(rawAt && rawAt.trim() !== "");
    const parsed = parseAtParam(rawAt, now);
    if (!parsed.ok) {
      return c.json({ error: parsed.error }, 400);
    }

    const serverTimeUtc = parsed.epochSec;
    const rawPlayerId = c.req.query("playerId");
    const playerId =
      rawPlayerId && rawPlayerId.trim() !== "" ? rawPlayerId.trim() : null;
    const db = c.env.DB;

    let broadcastStartUtc: number | null;
    let broadcastEndUtc: number | null;
    if (cachedBounds) {
      broadcastStartUtc = cachedBounds.startUtc;
      broadcastEndUtc = cachedBounds.endUtc;
    } else {
      const bounds = await db
        .prepare(
          `SELECT
             (SELECT slot_start_utc FROM songs ORDER BY slot_start_utc ASC LIMIT 1) AS start_utc,
             (SELECT slot_end_utc FROM songs ORDER BY slot_start_utc DESC LIMIT 1) AS end_utc`,
        )
        .first<BroadcastBoundsRow>();
      broadcastStartUtc = bounds?.start_utc ?? null;
      broadcastEndUtc = bounds?.end_utc ?? null;
      if (broadcastStartUtc !== null && broadcastEndUtc !== null) {
        cachedBounds = {
          startUtc: broadcastStartUtc,
          endUtc: broadcastEndUtc,
        };
      }
    }

    if (parsedDemo.isDemo) {
      const parsedRank = parsePreviewRankParam(c.req.query("rank"));
      if (!parsedRank.ok) {
        return c.json({ error: parsedRank.error }, 400);
      }

      const previewRow = await db
        .prepare(
          `SELECT ${PUBLIC_SONG_COLUMNS} FROM songs WHERE rank = ?1 LIMIT 1`,
        )
        .bind(parsedRank.rank)
        .first<SongRow>();

      if (!previewRow) {
        return c.json({ error: "Song not found" }, 404);
      }

      const upcomingRow =
        previewRow.rank > MIN_RANK
          ? await db
              .prepare(
                `SELECT ${UPCOMING_SONG_COLUMNS} FROM songs WHERE rank = ?1 LIMIT 1`,
              )
              .bind(previewRow.rank - 1)
              .first<UpcomingSongRow>()
          : null;

      return c.json(
        await buildPlayingResponse({
          db,
          lang,
          row: previewRow,
          upcomingRow,
          source: "preview",
          isDemoInt: 1,
          playerId,
          recordView: false,
          serverTimeUtc,
          broadcastStartUtc,
          broadcastEndUtc,
          nextEventUtc: null,
        }),
      );
    }

    if (broadcastStartUtc === null || broadcastEndUtc === null) {
      const emptyResponse: CurrentSongResponse = {
        status: "pre_broadcast",
        source: "schedule",
        serverTimeUtc,
        broadcastStartUtc: null,
        broadcastEndUtc: null,
        isDoublePointsDay: false,
        song: null,
        upcomingSong: null,
        nextEventUtc: null,
        attempt: null,
        questionShownAt: null,
      };
      return c.json(emptyResponse);
    }

    if (serverTimeUtc < broadcastStartUtc) {
      const firstSong = await db
        .prepare(
          `SELECT ${UPCOMING_SONG_COLUMNS} FROM songs ORDER BY estimated_start_utc ASC LIMIT 1`,
        )
        .first<UpcomingSongRow>();

      const response: CurrentSongResponse = {
        status: "pre_broadcast",
        source: "schedule",
        serverTimeUtc,
        broadcastStartUtc,
        broadcastEndUtc,
        isDoublePointsDay: isDoublePointsTime(serverTimeUtc),
        song: null,
        upcomingSong: firstSong ? toUpcomingSong(firstSong) : null,
        nextEventUtc: broadcastStartUtc,
        attempt: null,
        questionShownAt: null,
      };
      return c.json(response);
    }

    if (serverTimeUtc >= broadcastEndUtc) {
      const response: CurrentSongResponse = {
        status: "post_broadcast",
        source: "schedule",
        serverTimeUtc,
        broadcastStartUtc,
        broadcastEndUtc,
        isDoublePointsDay: isDoublePointsTime(serverTimeUtc),
        song: null,
        upcomingSong: null,
        nextEventUtc: null,
        attempt: null,
        questionShownAt: null,
      };
      return c.json(response);
    }

    if (!hasExplicitAt) {
      const liveResult = await resolveLiveSong({
        db,
        nowSec: serverTimeUtc,
        feedUrl: c.env.NPO_LIVE_FEED_URL,
        fetchFn: deps.fetchLiveFeed,
      });

      if (liveResult.matched) {
        const liveRow = await db
          .prepare(
            `SELECT ${PUBLIC_SONG_COLUMNS} FROM songs WHERE rank = ?1 LIMIT 1`,
          )
          .bind(liveResult.rank)
          .first<SongRow>();

        if (liveRow) {
          const upcomingRow = await db
            .prepare(
              `SELECT ${UPCOMING_SONG_COLUMNS} FROM songs
               WHERE estimated_start_utc >= ?1
               ORDER BY estimated_start_utc ASC
               LIMIT 1`,
            )
            .bind(liveRow.estimated_end_utc)
            .first<UpcomingSongRow>();

          const nextEventUtc =
            liveRow.estimated_end_utc > serverTimeUtc
              ? liveRow.estimated_end_utc
              : serverTimeUtc + LIVE_CACHE_TTL_SEC;

          return c.json(
            await buildPlayingResponse({
              db,
              lang,
              row: liveRow,
              upcomingRow,
              source: "live",
              isDemoInt: 0,
              playerId,
              recordView: true,
              serverTimeUtc,
              broadcastStartUtc,
              broadcastEndUtc,
              nextEventUtc,
              liveMeta: liveResult.liveMeta,
            }),
          );
        }
      }
    }

    const activeRow = await db
      .prepare(
        `SELECT ${PUBLIC_SONG_COLUMNS} FROM songs
         WHERE estimated_start_utc <= ?1 AND estimated_start_utc >= ?2 AND ?1 < estimated_end_utc
         ORDER BY estimated_start_utc DESC
         LIMIT 1`,
      )
      .bind(serverTimeUtc, serverTimeUtc - MAX_SONG_DURATION_SEC)
      .first<SongRow>();

    if (activeRow) {
      const upcomingRow = await db
        .prepare(
          `SELECT ${UPCOMING_SONG_COLUMNS} FROM songs
           WHERE estimated_start_utc >= ?1
           ORDER BY estimated_start_utc ASC
           LIMIT 1`,
        )
        .bind(activeRow.estimated_end_utc)
        .first<UpcomingSongRow>();

      return c.json(
        await buildPlayingResponse({
          db,
          lang,
          row: activeRow,
          upcomingRow,
          source: "schedule",
          isDemoInt: 0,
          playerId,
          recordView: !hasExplicitAt,
          serverTimeUtc,
          broadcastStartUtc,
          broadcastEndUtc,
          nextEventUtc: activeRow.estimated_end_utc,
        }),
      );
    }

    const nextRow = await db
      .prepare(
        `SELECT ${UPCOMING_SONG_COLUMNS} FROM songs
         WHERE estimated_start_utc > ?1
         ORDER BY estimated_start_utc ASC
         LIMIT 1`,
      )
      .bind(serverTimeUtc)
      .first<UpcomingSongRow>();

    const response: CurrentSongResponse = {
      status: "intermission",
      source: "schedule",
      serverTimeUtc,
      broadcastStartUtc,
      broadcastEndUtc,
      isDoublePointsDay: isDoublePointsTime(serverTimeUtc),
      song: null,
      upcomingSong: nextRow ? toUpcomingSong(nextRow) : null,
      nextEventUtc: nextRow ? nextRow.estimated_start_utc : broadcastEndUtc,
      attempt: null,
      questionShownAt: null,
    };
    return c.json(response);
  });

  return route;
}
