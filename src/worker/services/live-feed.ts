import {
  CET_OFFSET_SEC,
  HOUR_SECONDS,
  LIVE_CACHE_TTL_SEC,
  LIVE_STICKY_MAX_AGE_SEC,
  MAX_RANK,
  MIN_RANK,
} from "../../shared/constants.ts";
import { isRecord } from "../../shared/guards.ts";
import {
  normalizeText,
  similarityRatio,
  stripLeadingArticle,
} from "../../shared/text-normalize.ts";
import type { LiveFeedStatus, LiveMeta } from "../../shared/types.ts";
import { errorMessage, logError, logInfo, logWarn } from "../utils/log.ts";

export { LIVE_CACHE_TTL_SEC, LIVE_STICKY_MAX_AGE_SEC };

export const DEFAULT_NPO_LIVE_FEED_URL = "https://www.nporadio2.nl/api/tracks";
export const LIVE_FETCH_TIMEOUT_MS = 3000;
export const MAX_LIVE_FEED_BYTES = 512 * 1024;

const SLOT_NEIGHBOR_OFFSET_SEC = HOUR_SECONDS;
const TRACK_END_GRACE_SEC = 15;
const MAX_FUTURE_START_SKEW_SEC = 10;
const MAX_ENDED_AGE_SEC = 120;
const MAX_OPEN_TRACK_AGE_SEC = 600;
const LIVE_FUZZY_THRESHOLD = 0.85;
const MIN_LIVE_FUZZY_LENGTH = 5;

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
  matched_at: number | null;
  status: LiveFeedStatus;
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
  return normalizeText(raw.replace(/(?<=[a-z])!(?=[a-z])/gi, "i"));
}

function compactNormalized(norm: string): string {
  return norm.replace(/\s+/g, "");
}

function compactMatches(a: string, b: string): boolean {
  const ca = compactNormalized(a);
  const cb = compactNormalized(b);
  return ca.length >= 2 && ca === cb;
}

const COLLAB_NON_COMMA_RE =
  /(?:\s+(?:feat\.?|featuring|ft\.?|with|vs\.?|&)\s+|\s*\/\s*)/i;

function extractRankPrefix(raw: string): { rank: number | null; title: string } {
  const match = /^#(\d+)\s*(?:[:.\-–—]\s*|\s+)(.+)$/.exec(raw.trim());
  if (!match) {
    return { rank: null, title: raw };
  }
  const stripped = match[2]!.trim();
  if (!stripped) {
    return { rank: null, title: raw };
  }
  const parsed = Number.parseInt(match[1]!, 10);
  const rank =
    Number.isSafeInteger(parsed) && parsed >= MIN_RANK && parsed <= MAX_RANK
      ? parsed
      : null;
  return { rank, title: stripped };
}

function invertCommaArtist(segment: string): string | null {
  const parts = segment.split(",");
  if (parts.length !== 2) return null;
  const first = parts[0]!.trim();
  const second = parts[1]!.trim();
  if (!first || !second) return null;
  return `${second} ${first}`;
}

function stripParentheticals(raw: string): string {
  return raw.replace(/\([^)]*\)/g, " ").replace(/\[[^\]]*\]/g, " ");
}

function addArtistPart(unique: Set<string>, part: string): void {
  if (part.length < 2) return;
  unique.add(part);
  const withoutArticle = stripLeadingArticle(part);
  if (withoutArticle.length >= 2) {
    unique.add(withoutArticle);
  }
}

function extractArtistParts(raw: string): string[] {
  const parts = raw
    .split(/(?:\s+(?:feat\.?|featuring|ft\.?|with|vs\.?|&)\s+|\s*[,/]\s*)/i)
    .map((part) => normalizeForLiveMatch(part))
    .filter((part) => part.length >= 2);

  const unique = new Set<string>();
  for (const part of parts) {
    addArtistPart(unique, part);
  }

  for (const segment of raw.split(COLLAB_NON_COMMA_RE)) {
    const inverted = invertCommaArtist(segment);
    if (inverted) {
      addArtistPart(unique, normalizeForLiveMatch(inverted));
    }
  }

  return Array.from(unique);
}

function matchesFuzzyPair(a: string, b: string): boolean {
  if (a.length < MIN_LIVE_FUZZY_LENGTH || b.length < MIN_LIVE_FUZZY_LENGTH) {
    return false;
  }
  return similarityRatio(a, b) >= LIVE_FUZZY_THRESHOLD;
}

function scoreTitleMatch(liveTitle: string, songTitle: string): number {
  const cleanedLiveTitle = extractRankPrefix(liveTitle).title;
  const liveNorm = normalizeForLiveMatch(cleanedLiveTitle);
  const songNorm = normalizeForLiveMatch(songTitle);
  if (!liveNorm || !songNorm) return 0;

  if (liveNorm === songNorm) return 100;

  const liveNoArticle = stripLeadingArticle(liveNorm);
  const songNoArticle = stripLeadingArticle(songNorm);
  if (liveNoArticle && liveNoArticle === songNoArticle) return 95;

  const liveCore = normalizeForLiveMatch(stripParentheticals(cleanedLiveTitle));
  const songCore = normalizeForLiveMatch(stripParentheticals(songTitle));
  if (liveCore.length >= 2 && liveCore === songCore) return 90;

  const liveCoreNoArticle = stripLeadingArticle(liveCore);
  const songCoreNoArticle = stripLeadingArticle(songCore);
  if (liveCoreNoArticle.length >= 2 && liveCoreNoArticle === songCoreNoArticle) {
    return 85;
  }

  if (
    compactMatches(liveNorm, songNorm) ||
    compactMatches(liveNoArticle, songNoArticle) ||
    compactMatches(liveCore, songCore) ||
    compactMatches(liveCoreNoArticle, songCoreNoArticle)
  ) {
    return 82;
  }

  if (
    matchesFuzzyPair(liveNoArticle, songNoArticle) ||
    matchesFuzzyPair(liveCoreNoArticle, songCoreNoArticle)
  ) {
    return 70;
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

  if (!COLLAB_NON_COMMA_RE.test(liveArtist)) {
    const inverted = invertCommaArtist(liveArtist);
    if (inverted) {
      const invertedNorm = normalizeForLiveMatch(inverted);
      const invertedNoArticle = stripLeadingArticle(invertedNorm);
      if (
        invertedNorm === songNorm ||
        (invertedNoArticle && invertedNoArticle === songNoArticle)
      ) {
        return 95;
      }
    }
  }

  if (
    compactMatches(liveNorm, songNorm) ||
    compactMatches(liveNoArticle, songNoArticle)
  ) {
    return 92;
  }

  const liveParts = extractArtistParts(liveArtist);
  const songParts = extractArtistParts(songArtist);
  if (liveParts.length === 0 || songParts.length === 0) return 0;

  if (liveParts[0] === songParts[0]) return 85;

  const songPartSet = new Set(songParts);
  for (const part of liveParts) {
    if (songPartSet.has(part)) return 75;
  }

  const songCompactPartSet = new Set(
    songParts.map(compactNormalized).filter((part) => part.length >= 2),
  );
  for (const part of liveParts) {
    const compact = compactNormalized(part);
    if (compact.length >= 2 && songCompactPartSet.has(compact)) return 72;
  }

  for (const livePart of liveParts) {
    for (const songPart of songParts) {
      if (matchesFuzzyPair(livePart, songPart)) return 65;
    }
  }

  return 0;
}

function matchLiveTrackToSong(
  track: ParsedLiveTrack,
  candidates: CandidateSongRow[],
  nowSec: number,
): CandidateSongRow | null {
  const { rank: prefixedRank, title: cleanedLiveTitle } = extractRankPrefix(
    track.title,
  );
  let bestSong: CandidateSongRow | null = null;
  let bestScore = 0;
  let bestDistance = Number.POSITIVE_INFINITY;

  for (const candidate of candidates) {
    const titleScore = scoreTitleMatch(cleanedLiveTitle, candidate.title);
    if (titleScore === 0) continue;

    const artistScore = scoreArtistMatch(track.artist, candidate.artist);
    if (artistScore === 0) continue;

    const inCurrentSlot =
      candidate.slot_start_utc <= nowSec && nowSec < candidate.slot_end_utc;
    const totalScore =
      titleScore +
      artistScore +
      (inCurrentSlot ? 5 : 0) +
      (prefixedRank === candidate.rank ? 10 : 0);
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

  if (bestSong === null && prefixedRank !== null) {
    const rankCandidate = candidates.find((c) => c.rank === prefixedRank);
    if (
      rankCandidate &&
      (scoreTitleMatch(cleanedLiveTitle, rankCandidate.title) > 0 ||
        scoreArtistMatch(track.artist, rankCandidate.artist) > 0)
    ) {
      return rankCandidate;
    }
  }

  return bestSong;
}

function getEffectiveMatchedAt(row: LiveCacheRow): number | null {
  return row.matched_at ?? (row.status === "matched" ? row.fetched_at : null);
}

function canRetainStickyMatch(
  cached: LiveCacheRow | null,
  nowSec: number,
): cached is LiveCacheRow & { matched_rank: number } {
  if (
    cached === null ||
    cached.status !== "matched" ||
    cached.matched_rank === null
  ) {
    return false;
  }
  const effectiveMatchedAt = getEffectiveMatchedAt(cached);
  if (effectiveMatchedAt === null) {
    return false;
  }
  return (
    nowSec >= effectiveMatchedAt &&
    nowSec - effectiveMatchedAt <= LIVE_STICKY_MAX_AGE_SEC
  );
}

async function readLiveCache(db: D1Database): Promise<LiveCacheRow | null> {
  try {
    return await db
      .prepare(
        "SELECT id, fetched_at, raw_artist, raw_title, matched_rank, matched_at, status FROM live_cache WHERE id = 1",
      )
      .first<LiveCacheRow>();
  } catch (err) {
    logError("live_cache_read_failed", { error: errorMessage(err) });
    return null;
  }
}

export async function isLiveCacheMatchedForSong(
  db: D1Database,
  songRank: number,
  nowSec: number,
  maxAgeSec: number,
): Promise<boolean> {
  const cached = await readLiveCache(db);
  if (!cached) {
    return false;
  }
  return (
    cached.status === "matched" &&
    cached.matched_rank === songRank &&
    nowSec >= cached.fetched_at &&
    nowSec - cached.fetched_at <= maxAgeSec
  );
}

async function writeLiveCache(
  db: D1Database,
  row: Omit<LiveCacheRow, "id">,
): Promise<{ applied: boolean }> {
  try {
    const result = await db
      .prepare(
        `INSERT INTO live_cache (id, fetched_at, raw_artist, raw_title, matched_rank, matched_at, status)
         VALUES (1, ?1, ?2, ?3, ?4, ?5, ?6)
         ON CONFLICT(id) DO UPDATE SET
           fetched_at = excluded.fetched_at,
           raw_artist = CASE
             WHEN excluded.matched_rank = live_cache.matched_rank
               AND live_cache.matched_at IS NOT NULL
               AND (excluded.matched_at IS NULL OR excluded.matched_at < live_cache.matched_at)
             THEN live_cache.raw_artist
             ELSE excluded.raw_artist
           END,
           raw_title = CASE
             WHEN excluded.matched_rank = live_cache.matched_rank
               AND live_cache.matched_at IS NOT NULL
               AND (excluded.matched_at IS NULL OR excluded.matched_at < live_cache.matched_at)
             THEN live_cache.raw_title
             ELSE excluded.raw_title
           END,
           matched_rank = excluded.matched_rank,
           matched_at = CASE
             WHEN excluded.matched_rank = live_cache.matched_rank
               AND live_cache.matched_at IS NOT NULL
               AND excluded.matched_at IS NOT NULL
             THEN MAX(live_cache.matched_at, excluded.matched_at)
             ELSE excluded.matched_at
           END,
           status = excluded.status
         WHERE
           excluded.fetched_at >= live_cache.fetched_at
           AND (
             live_cache.matched_rank IS NULL
             OR COALESCE(live_cache.matched_at, live_cache.fetched_at) + ?7 < excluded.fetched_at
             OR (
               excluded.matched_rank IS NOT NULL
               AND excluded.matched_rank <= live_cache.matched_rank
             )
           )`,
      )
      .bind(
        row.fetched_at,
        row.raw_artist,
        row.raw_title,
        row.matched_rank,
        row.matched_at,
        row.status,
        LIVE_STICKY_MAX_AGE_SEC,
      )
      .run();
    return { applied: (result.meta?.changes ?? 0) > 0 };
  } catch (err) {
    logError("live_cache_write_failed", { error: errorMessage(err) });
    return { applied: true };
  }
}

async function commitLiveCacheAndResolve(
  db: D1Database,
  row: Omit<LiveCacheRow, "id">,
  resolution: LiveResolution,
): Promise<LiveResolution> {
  const { applied } = await writeLiveCache(db, row);
  if (applied) {
    return resolution;
  }

  const latest = await readLiveCache(db);
  if (latest && latest.status === "matched" && latest.matched_rank !== null) {
    return {
      matched: true,
      rank: latest.matched_rank,
      liveMeta: {
        fetchedAt: latest.fetched_at,
        rawArtist: latest.raw_artist,
        rawTitle: latest.raw_title,
        status: latest.status,
      },
    };
  }
  return resolution;
}

async function resolveMissWithStickiness(
  db: D1Database,
  cached: LiveCacheRow | null,
  nowSec: number,
  missStatus: Exclude<LiveFeedStatus, "matched">,
  rawArtist: string | null,
  rawTitle: string | null,
): Promise<LiveResolution> {
  if (canRetainStickyMatch(cached, nowSec)) {
    const prevMatchedAt = getEffectiveMatchedAt(cached)!;
    logInfo("live_feed_sticky_hold", {
      reason: missStatus,
      retainedRank: cached.matched_rank,
      matchedAgeSec: nowSec - prevMatchedAt,
      ...(rawArtist !== null ? { rawArtist } : {}),
      ...(rawTitle !== null ? { rawTitle } : {}),
    });
    return commitLiveCacheAndResolve(
      db,
      {
        fetched_at: nowSec,
        raw_artist: cached.raw_artist,
        raw_title: cached.raw_title,
        matched_rank: cached.matched_rank,
        matched_at: prevMatchedAt,
        status: "matched",
      },
      {
        matched: true,
        rank: cached.matched_rank,
        liveMeta: {
          fetchedAt: nowSec,
          rawArtist: cached.raw_artist,
          rawTitle: cached.raw_title,
          status: "matched",
        },
      },
    );
  }

  if (missStatus === "unmatched") {
    logWarn("live_feed_unmatched", { rawArtist, rawTitle });
  }

  const resolution: LiveResolution =
    missStatus === "unmatched"
      ? {
          matched: false,
          liveMeta: {
            fetchedAt: nowSec,
            rawArtist,
            rawTitle,
            status: "unmatched",
          },
        }
      : { matched: false };

  return commitLiveCacheAndResolve(
    db,
    {
      fetched_at: nowSec,
      raw_artist: rawArtist,
      raw_title: rawTitle,
      matched_rank: null,
      matched_at: null,
      status: missStatus,
    },
    resolution,
  );
}

async function readBoundedJson(
  res: Response,
  maxBytes: number = MAX_LIVE_FEED_BYTES,
): Promise<unknown> {
  const contentLengthHeader = res.headers.get("content-length");
  if (contentLengthHeader) {
    const declaredLength = Number(contentLengthHeader);
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      throw new Error(`Live feed response exceeds ${maxBytes} bytes`);
    }
  }

  if (!res.body) {
    const text = await res.text();
    if (new TextEncoder().encode(text).byteLength > maxBytes) {
      throw new Error(`Live feed response exceeds ${maxBytes} bytes`);
    }
    return JSON.parse(text) as unknown;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let totalBytes = 0;
  let text = "";

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel();
        throw new Error(`Live feed response exceeds ${maxBytes} bytes`);
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
  } finally {
    reader.releaseLock();
  }

  return JSON.parse(text) as unknown;
}

async function loadAdjacentSlotCandidates(
  db: D1Database,
  nowSec: number,
): Promise<CandidateSongRow[]> {
  const currentSlotStart =
    Math.floor(nowSec / SLOT_NEIGHBOR_OFFSET_SEC) * SLOT_NEIGHBOR_OFFSET_SEC;
  const result = await db
    .prepare(
      `SELECT rank, artist, title, slot_start_utc, slot_end_utc, estimated_start_utc, estimated_end_utc
       FROM songs
       WHERE slot_start_utc >= ?1 AND slot_start_utc <= ?2
       ORDER BY slot_start_utc ASC, rank DESC`,
    )
    .bind(
      currentSlotStart - SLOT_NEIGHBOR_OFFSET_SEC,
      currentSlotStart + SLOT_NEIGHBOR_OFFSET_SEC,
    )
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
      logWarn("live_feed_http_error", { status: res.status });
      return resolveMissWithStickiness(db, cached, nowSec, "error", null, null);
    }
    payload = await readBoundedJson(res);
  } catch (err) {
    logWarn("live_feed_fetch_failed", { error: errorMessage(err) });
    return resolveMissWithStickiness(db, cached, nowSec, "error", null, null);
  }

  const activeTrack = extractActiveTrack(payload, nowSec);
  if (!activeTrack) {
    return resolveMissWithStickiness(db, cached, nowSec, "empty", null, null);
  }

  let matchedSong: CandidateSongRow | null = null;
  try {
    const candidates = await loadAdjacentSlotCandidates(db, nowSec);
    matchedSong = matchLiveTrackToSong(activeTrack, candidates, nowSec);
  } catch (err) {
    logError("live_feed_match_failed", { error: errorMessage(err) });
    return resolveMissWithStickiness(
      db,
      cached,
      nowSec,
      "error",
      activeTrack.artist,
      activeTrack.title,
    );
  }

  if (!matchedSong) {
    return resolveMissWithStickiness(
      db,
      cached,
      nowSec,
      "unmatched",
      activeTrack.artist,
      activeTrack.title,
    );
  }

  if (canRetainStickyMatch(cached, nowSec) && matchedSong.rank > cached.matched_rank) {
    const prevMatchedAt = getEffectiveMatchedAt(cached)!;
    logWarn("live_feed_rank_regression_ignored", {
      previousRank: cached.matched_rank,
      candidateRank: matchedSong.rank,
      rawArtist: activeTrack.artist,
      rawTitle: activeTrack.title,
      matchedAgeSec: nowSec - prevMatchedAt,
    });
    return commitLiveCacheAndResolve(
      db,
      {
        fetched_at: nowSec,
        raw_artist: cached.raw_artist,
        raw_title: cached.raw_title,
        matched_rank: cached.matched_rank,
        matched_at: prevMatchedAt,
        status: "matched",
      },
      {
        matched: true,
        rank: cached.matched_rank,
        liveMeta: {
          fetchedAt: nowSec,
          rawArtist: cached.raw_artist,
          rawTitle: cached.raw_title,
          status: "matched",
        },
      },
    );
  }

  const liveMeta: LiveMeta = {
    fetchedAt: nowSec,
    rawArtist: activeTrack.artist,
    rawTitle: activeTrack.title,
    status: "matched",
    ...(activeTrack.imageUrl ? { imageUrl: activeTrack.imageUrl } : {}),
  };

  return commitLiveCacheAndResolve(
    db,
    {
      fetched_at: nowSec,
      raw_artist: activeTrack.artist,
      raw_title: activeTrack.title,
      matched_rank: matchedSong.rank,
      matched_at: nowSec,
      status: "matched",
    },
    {
      matched: true,
      rank: matchedSong.rank,
      liveMeta,
    },
  );
}
