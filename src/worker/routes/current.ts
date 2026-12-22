import { Hono } from "hono";
import type {
  CurrentSongResponse,
  Difficulty,
  MatchMethod,
  PlayerAttempt,
  Points,
  PublicSong,
  UpcomingSong,
} from "../../shared/types.ts";
import type { AppBindings, AppDeps } from "../types.ts";
import { LIVE_CACHE_TTL_SEC, resolveLiveSong } from "../services/live-feed.ts";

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
         a.match_method,
         a.submitted_at,
         s.answer AS official_answer
       FROM answers a
       INNER JOIN songs s ON s.rank = a.song_rank
       WHERE a.player_id = ?1 AND a.song_rank = ?2 AND a.is_demo = ?3
       LIMIT 1`,
    )
    .bind(playerId, songRank, isDemoInt)
    .first<AttemptRow & { official_answer: string }>();

  if (!row) {
    return { attempt: null, officialAnswer: null };
  }

  return {
    attempt: {
      submittedText: row.submitted_text,
      isCorrect: row.is_correct === 1,
      pointsAwarded: row.points_awarded,
      matchMethod: row.match_method,
      submittedAt: row.submitted_at,
    },
    officialAnswer: row.official_answer,
  };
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

const DEFAULT_PREVIEW_RANK = 2000;
const MIN_PREVIEW_RANK = 1;
const MAX_PREVIEW_RANK = 2000;

function parseDemoParam(
  raw: string | undefined,
): { ok: true; isDemo: boolean } | { ok: false; error: string } {
  if (raw === undefined || raw === "" || raw === "0") {
    return { ok: true, isDemo: false };
  }
  if (raw === "1") {
    return { ok: true, isDemo: true };
  }
  return { ok: false, error: "demo query parameter must be 0 or 1" };
}

function parsePreviewRankParam(
  raw: string | undefined,
): { ok: true; rank: number } | { ok: false; error: string } {
  if (raw === undefined || raw.trim() === "") {
    return { ok: true, rank: DEFAULT_PREVIEW_RANK };
  }
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    return { ok: false, error: "rank must be an integer between 1 and 2000" };
  }
  const rank = Number(trimmed);
  if (
    !Number.isSafeInteger(rank) ||
    rank < MIN_PREVIEW_RANK ||
    rank > MAX_PREVIEW_RANK
  ) {
    return { ok: false, error: "rank must be an integer between 1 and 2000" };
  }
  return { ok: true, rank };
}

export function createCurrentRoute(deps: AppDeps = {}) {
  const now = deps.now ?? (() => new Date());
  const route = new Hono<{ Bindings: AppBindings }>();

  route.get("/", async (c) => {
    const parsedDemo = parseDemoParam(c.req.query("demo"));
    if (!parsedDemo.ok) {
      return c.json({ error: parsedDemo.error }, 400);
    }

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

    try {
      const bounds = await db
        .prepare(
          "SELECT MIN(slot_start_utc) AS start_utc, MAX(slot_end_utc) AS end_utc FROM songs",
        )
        .first<BroadcastBoundsRow>();

      const broadcastStartUtc = bounds?.start_utc ?? null;
      const broadcastEndUtc = bounds?.end_utc ?? null;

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
          previewRow.rank > MIN_PREVIEW_RANK
            ? await db
                .prepare(
                  `SELECT ${UPCOMING_SONG_COLUMNS} FROM songs WHERE rank = ?1 LIMIT 1`,
                )
                .bind(previewRow.rank - 1)
                .first<UpcomingSongRow>()
            : null;

        const { attempt, officialAnswer } = await lookupAttempt(
          db,
          playerId,
          previewRow.rank,
          1,
        );
        const song = toPublicSong(previewRow);
        if (attempt !== null && officialAnswer !== null) {
          song.officialAnswer = officialAnswer;
        }

        const response: CurrentSongResponse = {
          status: "playing",
          source: "preview",
          serverTimeUtc,
          broadcastStartUtc,
          broadcastEndUtc,
          song,
          upcomingSong: upcomingRow ? toUpcomingSong(upcomingRow) : null,
          nextEventUtc: null,
          attempt,
        };
        return c.json(response);
      }

      if (broadcastStartUtc === null || broadcastEndUtc === null) {
        const emptyResponse: CurrentSongResponse = {
          status: "pre_broadcast",
          source: "schedule",
          serverTimeUtc,
          broadcastStartUtc: null,
          broadcastEndUtc: null,
          song: null,
          upcomingSong: null,
          nextEventUtc: null,
          attempt: null,
        };
        return c.json(emptyResponse);
      }

      if (serverTimeUtc < broadcastStartUtc) {
        const firstSong = await db
          .prepare(
            `SELECT ${UPCOMING_SONG_COLUMNS} FROM songs ORDER BY estimated_start_utc ASC, rank DESC LIMIT 1`,
          )
          .first<UpcomingSongRow>();

        const response: CurrentSongResponse = {
          status: "pre_broadcast",
          source: "schedule",
          serverTimeUtc,
          broadcastStartUtc,
          broadcastEndUtc,
          song: null,
          upcomingSong: firstSong ? toUpcomingSong(firstSong) : null,
          nextEventUtc: broadcastStartUtc,
          attempt: null,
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
          song: null,
          upcomingSong: null,
          nextEventUtc: null,
          attempt: null,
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
                 ORDER BY estimated_start_utc ASC, rank DESC
                 LIMIT 1`,
              )
              .bind(liveRow.estimated_end_utc)
              .first<UpcomingSongRow>();

            const nextEventUtc =
              liveRow.estimated_end_utc > serverTimeUtc
                ? liveRow.estimated_end_utc
                : serverTimeUtc + LIVE_CACHE_TTL_SEC;

            const { attempt, officialAnswer } = await lookupAttempt(
              db,
              playerId,
              liveRow.rank,
              0,
            );
            const song = toPublicSong(liveRow);
            if (attempt !== null && officialAnswer !== null) {
              song.officialAnswer = officialAnswer;
            }

            const response: CurrentSongResponse = {
              status: "playing",
              source: "live",
              serverTimeUtc,
              broadcastStartUtc,
              broadcastEndUtc,
              song,
              upcomingSong: upcomingRow ? toUpcomingSong(upcomingRow) : null,
              nextEventUtc,
              attempt,
              liveMeta: liveResult.liveMeta,
            };
            return c.json(response);
          }
        }
      }

      const activeRow = await db
        .prepare(
          `SELECT ${PUBLIC_SONG_COLUMNS} FROM songs
           WHERE estimated_start_utc <= ?1 AND ?1 < estimated_end_utc
           ORDER BY estimated_start_utc DESC, rank DESC
           LIMIT 1`,
        )
        .bind(serverTimeUtc)
        .first<SongRow>();

      if (activeRow) {
        const upcomingRow = await db
          .prepare(
            `SELECT ${UPCOMING_SONG_COLUMNS} FROM songs
             WHERE estimated_start_utc >= ?1
             ORDER BY estimated_start_utc ASC, rank DESC
             LIMIT 1`,
          )
          .bind(activeRow.estimated_end_utc)
          .first<UpcomingSongRow>();

        const { attempt, officialAnswer } = await lookupAttempt(
          db,
          playerId,
          activeRow.rank,
          0,
        );
        const song = toPublicSong(activeRow);
        if (attempt !== null && officialAnswer !== null) {
          song.officialAnswer = officialAnswer;
        }

        const response: CurrentSongResponse = {
          status: "playing",
          source: "schedule",
          serverTimeUtc,
          broadcastStartUtc,
          broadcastEndUtc,
          song,
          upcomingSong: upcomingRow ? toUpcomingSong(upcomingRow) : null,
          nextEventUtc: activeRow.estimated_end_utc,
          attempt,
        };
        return c.json(response);
      }

      const nextRow = await db
        .prepare(
          `SELECT ${UPCOMING_SONG_COLUMNS} FROM songs
           WHERE estimated_start_utc > ?1
           ORDER BY estimated_start_utc ASC, rank DESC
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
        song: null,
        upcomingSong: nextRow ? toUpcomingSong(nextRow) : null,
        nextEventUtc: nextRow ? nextRow.estimated_start_utc : broadcastEndUtc,
        attempt: null,
      };
      return c.json(response);
    } catch (err) {
      console.error("Failed to load current song:", err);
      return c.json({ error: "Failed to load current song" }, 500);
    }
  });

  return route;
}
