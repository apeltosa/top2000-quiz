import type { LiveMeta } from "../../shared/types.ts";

export const DEFAULT_NPO_LIVE_FEED_URL = "https://www.nporadio2.nl/api/tracks";
export const LIVE_CACHE_TTL_SEC = 15;
export const LIVE_FETCH_TIMEOUT_MS = 3000;

const SLOT_NEIGHBOR_OFFSET_SEC = 3600;
/** Dec 25–31, 2026 are in Central European Time (UTC+01:00, winter time). */
const CET_OFFSET_SEC = 3600;
const TRACK_END_GRACE_SEC = 15;
const MAX_FUTURE_START_SKEW_SEC = 60;
const MAX_ENDED_AGE_SEC = 120;
const MAX_OPEN_TRACK_AGE_SEC = 600;

interface ParsedLiveTrack {
  artist: string;
  title: string;
  imageUrl: string | null;
  startSec: number | null;
  endSec: number | null;
}

interface CandidateSongRow {
  rank: number;
  artist: string;
  title: string;
  slot_start_utc: number;
  slot_end_utc: number;
  estimated_start_utc: number;
  estimated_end_utc: number;
}

interface LiveCacheRow {
  id: number;
  fetched_at: number;
  raw_artist: string | null;
  raw_title: string | null;
  matched_rank: number | null;
  status: string;
}

export type LiveResolution =
  | { matched: true; rank: number; liveMeta: LiveMeta }
  | { matched: false; liveMeta?: LiveMeta };

export interface ResolveLiveOptions {
  db: D1Database;
  nowSec: number;
  feedUrl?: string;
  fetchFn?: typeof fetch;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toNonEmptyString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function toImageUrl(record: Record<string, unknown>): string | null {
  return (
    toNonEmptyString(record["image_url_400x400"]) ??
    toNonEmptyString(record["image_url_200x200"]) ??
    toNonEmptyString(record["imageUrl"])
  );
}

/**
 * Parses NPO timestamps into Unix epoch seconds.
 * NPO's `/api/tracks` emits naive local CET timestamps (e.g. `"2026-12-22T13:54:15"`)
 * with no timezone suffix; explicit ISO offsets and `Z` are also honored.
 */
export function parseNpoTimestampToUtcSec(value: unknown): number | null {
  const raw = toNonEmptyString(value);
  if (!raw) return null;

  if (/(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw)) {
    const parsedMs = Date.parse(raw);
    return Number.isNaN(parsedMs) ? null : Math.floor(parsedMs / 1000);
  }

  const match =
    /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2}):(\d{2})(?:\.\d+)?$/.exec(raw);
  if (!match) return null;

  const year = Number.parseInt(match[1]!, 10);
  const month = Number.parseInt(match[2]!, 10);
  const day = Number.parseInt(match[3]!, 10);
  const hour = Number.parseInt(match[4]!, 10);
  const minute = Number.parseInt(match[5]!, 10);
  const second = Number.parseInt(match[6]!, 10);

  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  ) {
    return null;
  }

  const localEpochSec = Math.floor(
    Date.UTC(year, month - 1, day, hour, minute, second) / 1000,
  );
  return localEpochSec - CET_OFFSET_SEC;
}

function parseTrackObject(value: unknown): ParsedLiveTrack | null {
  if (!isRecord(value)) return null;

  const artist = toNonEmptyString(value["artist"]);
  const title = toNonEmptyString(value["title"]);
  if (!artist || !title) return null;

  const startSec = parseNpoTimestampToUtcSec(
    value["startdatetime"] ?? value["startDateTime"] ?? value["startedAt"],
  );
  const endSec = parseNpoTimestampToUtcSec(
    value["enddatetime"] ?? value["endDateTime"] ?? value["endedAt"],
  );

  return {
    artist,
    title,
    imageUrl: toImageUrl(value),
    startSec,
    endSec,
  };
}

/**
 * Extracts the currently active live track from supported payload shapes:
 * - NPO Radio 2 `{ data: [{ artist, title, startdatetime?, enddatetime?, ... }] }`
 * - Wrapper `{ nowPlaying: { artist, title, ... } }`
 * - Generic flat `{ artist, title, ... }`
 */
export function extractActiveTrack(
  payload: unknown,
  nowSec: number,
): ParsedLiveTrack | null {
  if (!isRecord(payload)) return null;

  const dataField = payload["data"];
  if (Array.isArray(dataField)) {
    const parsedTracks: Array<{ track: ParsedLiveTrack; index: number }> = [];
    for (let i = 0; i < dataField.length; i++) {
      const track = parseTrackObject(dataField[i]);
      if (track) {
        parsedTracks.push({ track, index: i });
      }
    }

    if (parsedTracks.length === 0) return null;

    const timestamped = parsedTracks.filter(
      (entry) => entry.track.startSec !== null,
    );
    if (timestamped.length === 0) {
      return parsedTracks[0]!.track;
    }

    const candidatesNotFarFuture = timestamped.filter(
      (entry) => entry.track.startSec! <= nowSec + MAX_FUTURE_START_SKEW_SEC,
    );
    if (candidatesNotFarFuture.length === 0) return null;

    const active = candidatesNotFarFuture.filter(({ track }) => {
      if (track.endSec !== null) {
        return nowSec <= track.endSec + TRACK_END_GRACE_SEC;
      }
      return nowSec - track.startSec! <= MAX_OPEN_TRACK_AGE_SEC;
    });

    const sortByNewestStart = (
      a: { track: ParsedLiveTrack; index: number },
      b: { track: ParsedLiveTrack; index: number },
    ) => {
      const delta = b.track.startSec! - a.track.startSec!;
      return delta !== 0 ? delta : a.index - b.index;
    };

    if (active.length > 0) {
      active.sort(sortByNewestStart);
      return active[0]!.track;
    }

    // No strictly active window; allow a very recently finished track only.
    candidatesNotFarFuture.sort(sortByNewestStart);
    const newest = candidatesNotFarFuture[0]!.track;
    if (newest.endSec !== null) {
      return nowSec - newest.endSec <= MAX_ENDED_AGE_SEC ? newest : null;
    }
    return nowSec - newest.startSec! <= MAX_OPEN_TRACK_AGE_SEC ? newest : null;
  }

  const nowPlaying = payload["nowPlaying"];
  if (isRecord(nowPlaying)) {
    return parseTrackObject(nowPlaying);
  }

  return parseTrackObject(payload);
}

/**
 * Normalizes artist/title strings for fuzzy matching.
 * Explicitly folds `ø`/`Ø` and other non-NFD characters before diacritic stripping.
 */
export function normalizeForLiveMatch(raw: string): string {
  return raw
    .replaceAll("ø", "o")
    .replaceAll("Ø", "o")
    .replaceAll("æ", "ae")
    .replaceAll("Æ", "ae")
    .replaceAll("œ", "oe")
    .replaceAll("Œ", "oe")
    .replaceAll("ß", "ss")
    .replaceAll("ł", "l")
    .replaceAll("Ł", "l")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’‘`´]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function stripParentheticals(raw: string): string {
  return raw.replace(/\([^)]*\)/g, " ").replace(/\[[^\]]*\]/g, " ");
}

function stripLeadingArticle(normalized: string): string {
  return normalized.replace(/^(?:the|a|an|de|het|een)\s+/, "").trim();
}

function extractArtistParts(raw: string): string[] {
  const parts = raw
    .split(/(?:\s+(?:feat\.?|featuring|ft\.?|with|vs\.?|&)\s+|\s*[,/]\s*)/i)
    .map((part) => normalizeForLiveMatch(part))
    .filter((part) => part.length >= 2);

  const unique = new Set<string>();
  for (const part of parts) {
    unique.add(part);
    const withoutArticle = stripLeadingArticle(part);
    if (withoutArticle.length >= 2) {
      unique.add(withoutArticle);
    }
  }
  return Array.from(unique);
}

function scoreTitleMatch(liveTitle: string, songTitle: string): number {
  const liveNorm = normalizeForLiveMatch(liveTitle);
  const songNorm = normalizeForLiveMatch(songTitle);
  if (!liveNorm || !songNorm) return 0;

  if (liveNorm === songNorm) return 100;

  const liveNoArticle = stripLeadingArticle(liveNorm);
  const songNoArticle = stripLeadingArticle(songNorm);
  if (liveNoArticle && liveNoArticle === songNoArticle) return 95;

  const liveCore = normalizeForLiveMatch(stripParentheticals(liveTitle));
  const songCore = normalizeForLiveMatch(stripParentheticals(songTitle));
  if (liveCore.length >= 2 && liveCore === songCore) return 90;

  const liveCoreNoArticle = stripLeadingArticle(liveCore);
  const songCoreNoArticle = stripLeadingArticle(songCore);
  if (liveCoreNoArticle.length >= 2 && liveCoreNoArticle === songCoreNoArticle) {
    return 85;
  }

  return 0;
}

function scoreArtistMatch(liveArtist: string, songArtist: string): number {
  const liveNorm = normalizeForLiveMatch(liveArtist);
  const songNorm = normalizeForLiveMatch(songArtist);
  if (!liveNorm || !songNorm) return 0;

  if (liveNorm === songNorm) return 100;

  const liveNoArticle = stripLeadingArticle(liveNorm);
  const songNoArticle = stripLeadingArticle(songNorm);
  if (liveNoArticle && liveNoArticle === songNoArticle) return 95;

  const liveParts = extractArtistParts(liveArtist);
  const songParts = extractArtistParts(songArtist);
  if (liveParts.length === 0 || songParts.length === 0) return 0;

  if (liveParts[0] === songParts[0]) return 85;

  const songPartSet = new Set(songParts);
  for (const part of liveParts) {
    if (songPartSet.has(part)) return 75;
  }

  return 0;
}

function matchLiveTrackToSong(
  track: ParsedLiveTrack,
  candidates: CandidateSongRow[],
  nowSec: number,
): CandidateSongRow | null {
  let bestSong: CandidateSongRow | null = null;
  let bestScore = 0;
  let bestDistance = Number.POSITIVE_INFINITY;

  for (const candidate of candidates) {
    const titleScore = scoreTitleMatch(track.title, candidate.title);
    if (titleScore === 0) continue;

    const artistScore = scoreArtistMatch(track.artist, candidate.artist);
    if (artistScore === 0) continue;

    const inCurrentSlot =
      candidate.slot_start_utc <= nowSec && nowSec < candidate.slot_end_utc;
    const totalScore = titleScore + artistScore + (inCurrentSlot ? 5 : 0);
    const distance = Math.abs(candidate.estimated_start_utc - nowSec);

    if (
      totalScore > bestScore ||
      (totalScore === bestScore && distance < bestDistance)
    ) {
      bestScore = totalScore;
      bestDistance = distance;
      bestSong = candidate;
    }
  }

  return bestSong;
}

async function readLiveCache(db: D1Database): Promise<LiveCacheRow | null> {
  try {
    return await db
      .prepare(
        "SELECT id, fetched_at, raw_artist, raw_title, matched_rank, status FROM live_cache WHERE id = 1",
      )
      .first<LiveCacheRow>();
  } catch (err) {
    console.error("Failed to read live_cache:", err);
    return null;
  }
}

async function writeLiveCache(
  db: D1Database,
  row: Omit<LiveCacheRow, "id">,
): Promise<void> {
  try {
    await db
      .prepare(
        `INSERT OR REPLACE INTO live_cache (id, fetched_at, raw_artist, raw_title, matched_rank, status)
         VALUES (1, ?1, ?2, ?3, ?4, ?5)`,
      )
      .bind(
        row.fetched_at,
        row.raw_artist,
        row.raw_title,
        row.matched_rank,
        row.status,
      )
      .run();
  } catch (err) {
    console.error("Failed to write live_cache:", err);
  }
}

async function loadAdjacentSlotCandidates(
  db: D1Database,
  nowSec: number,
): Promise<CandidateSongRow[]> {
  const result = await db
    .prepare(
      `SELECT rank, artist, title, slot_start_utc, slot_end_utc, estimated_start_utc, estimated_end_utc
       FROM songs
       WHERE slot_start_utc <= ?1 + ?2 AND slot_end_utc > ?1 - ?2
       ORDER BY slot_start_utc ASC, rank DESC`,
    )
    .bind(nowSec, SLOT_NEIGHBOR_OFFSET_SEC)
    .all<CandidateSongRow>();

  return result.results ?? [];
}

export async function resolveLiveSong(
  options: ResolveLiveOptions,
): Promise<LiveResolution> {
  const { db, nowSec } = options;
  const cached = await readLiveCache(db);

  if (
    cached &&
    nowSec >= cached.fetched_at &&
    nowSec - cached.fetched_at < LIVE_CACHE_TTL_SEC
  ) {
    const liveMeta: LiveMeta = {
      fetchedAt: cached.fetched_at,
      rawArtist: cached.raw_artist,
      rawTitle: cached.raw_title,
      status: cached.status,
    };

    if (cached.status === "matched" && cached.matched_rank !== null) {
      return { matched: true, rank: cached.matched_rank, liveMeta };
    }
    return { matched: false, liveMeta };
  }

  const feedUrl = options.feedUrl?.trim() || DEFAULT_NPO_LIVE_FEED_URL;
  const fetchFn = options.fetchFn ?? fetch;

  let payload: unknown;
  try {
    const res = await fetchFn(feedUrl, {
      signal: AbortSignal.timeout(LIVE_FETCH_TIMEOUT_MS),
      headers: { Accept: "application/json" },
    });
    if (!res.ok) {
      await writeLiveCache(db, {
        fetched_at: nowSec,
        raw_artist: null,
        raw_title: null,
        matched_rank: null,
        status: "error",
      });
      return { matched: false };
    }
    payload = await res.json();
  } catch (err) {
    console.warn("Live feed fetch failed, falling back to schedule:", err);
    await writeLiveCache(db, {
      fetched_at: nowSec,
      raw_artist: null,
      raw_title: null,
      matched_rank: null,
      status: "error",
    });
    return { matched: false };
  }

  const activeTrack = extractActiveTrack(payload, nowSec);
  if (!activeTrack) {
    await writeLiveCache(db, {
      fetched_at: nowSec,
      raw_artist: null,
      raw_title: null,
      matched_rank: null,
      status: "empty",
    });
    return { matched: false };
  }

  let matchedSong: CandidateSongRow | null = null;
  try {
    const candidates = await loadAdjacentSlotCandidates(db, nowSec);
    matchedSong = matchLiveTrackToSong(activeTrack, candidates, nowSec);
  } catch (err) {
    console.error("Failed to match live track against D1 songs:", err);
    await writeLiveCache(db, {
      fetched_at: nowSec,
      raw_artist: activeTrack.artist,
      raw_title: activeTrack.title,
      matched_rank: null,
      status: "error",
    });
    return { matched: false };
  }

  if (!matchedSong) {
    await writeLiveCache(db, {
      fetched_at: nowSec,
      raw_artist: activeTrack.artist,
      raw_title: activeTrack.title,
      matched_rank: null,
      status: "unmatched",
    });
    return {
      matched: false,
      liveMeta: {
        fetchedAt: nowSec,
        rawArtist: activeTrack.artist,
        rawTitle: activeTrack.title,
        status: "unmatched",
      },
    };
  }

  await writeLiveCache(db, {
    fetched_at: nowSec,
    raw_artist: activeTrack.artist,
    raw_title: activeTrack.title,
    matched_rank: matchedSong.rank,
    status: "matched",
  });

  const liveMeta: LiveMeta = {
    fetchedAt: nowSec,
    rawArtist: activeTrack.artist,
    rawTitle: activeTrack.title,
    status: "matched",
    ...(activeTrack.imageUrl ? { imageUrl: activeTrack.imageUrl } : {}),
  };

  return {
    matched: true,
    rank: matchedSong.rank,
    liveMeta,
  };
}
