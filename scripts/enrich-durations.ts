export const DEFAULT_DURATION_SEC = 230;
export const MIN_DURATION_SEC = 90;
export const MAX_DURATION_SEC = 900;
export const DEFAULT_DELAY_MS = 250;
export const DEFAULT_CHECKPOINT_PATH = "data/song-durations.json";
export const DEFAULT_CSV_PATH =
  "docs/TOP 2000 list - 2026 - NPO_Radio2_Top2000_2026_Schedule.csv";

export type DurationSource = "deezer" | "itunes" | "default";

export interface SongLookupInput {
  rank: number;
  artist: string;
  title: string;
}

export interface SongDurationEntry {
  rank: number;
  artist: string;
  title: string;
  durationSec: number;
  source: DurationSource;
  matchedArtist?: string;
  matchedTitle?: string;
  rawDurationSec?: number;
  fetchedAt: string;
}

export interface FetchSongDurationResult {
  entry: SongDurationEntry;
  cacheable: boolean;
}

export interface FetchSongDurationOptions {
  fetchFn?: typeof fetch;
  nowFn?: () => Date;
}

export type DurationCheckpoint = Record<string, SongDurationEntry>;

export interface EnrichSongsOptions {
  checkpoint?: DurationCheckpoint;
  limit?: number;
  delayMs?: number;
  fetchFn?: typeof fetch;
  sleepFn?: (ms: number) => Promise<void>;
  nowFn?: () => Date;
  onSave?: (checkpoint: DurationCheckpoint) => Promise<void>;
}

export interface EnrichSongsSummary {
  checkpoint: DurationCheckpoint;
  fetched: number;
  skipped: number;
  transientFailures: number;
  deezerHits: number;
  itunesHits: number;
  defaultHits: number;
}

export interface CliOptions {
  limit: number | undefined;
  delayMs: number;
  checkpointPath: string;
  csvPath: string;
}

interface CandidateTrack {
  artist: string;
  title: string;
  rawDurationSec: number;
}

export function clampDurationSec(seconds: number): number {
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return DEFAULT_DURATION_SEC;
  }
  const rounded = Math.round(seconds);
  if (rounded < MIN_DURATION_SEC) return MIN_DURATION_SEC;
  if (rounded > MAX_DURATION_SEC) return MAX_DURATION_SEC;
  return rounded;
}

export function stripEditionSuffix(title: string): string {
  return title
    .replace(
      /\s*\((?:albumversie|album version|radio edit|single version|single edit|remastered[^)]*|live[^)]*|mono|stereo|edit|version)\)\s*$/i,
      "",
    )
    .trim();
}

export function normalizeForMatch(text: string): string {
  return text
    .replace(/[øØ]/g, "o")
    .replace(/ß/g, "ss")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[’'`]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function tokenOverlapScore(expected: string, actual: string): number {
  if (!expected || !actual) return 0;
  if (expected === actual) return 1;
  if (actual.includes(expected) || expected.includes(actual)) return 0.85;

  const expectedTokens = new Set(expected.split(" ").filter(Boolean));
  const actualTokens = new Set(actual.split(" ").filter(Boolean));
  if (expectedTokens.size === 0 || actualTokens.size === 0) return 0;

  let matches = 0;
  for (const token of expectedTokens) {
    if (actualTokens.has(token)) matches += 1;
  }
  return matches / Math.max(expectedTokens.size, actualTokens.size);
}

function pickBestTrackMatch(
  targetArtist: string,
  targetTitle: string,
  candidates: CandidateTrack[],
): CandidateTrack | null {
  const normArtist = normalizeForMatch(targetArtist);
  const normTitle = normalizeForMatch(stripEditionSuffix(targetTitle));

  let best: CandidateTrack | null = null;
  let bestScore = 0;

  for (const candidate of candidates) {
    if (
      !Number.isFinite(candidate.rawDurationSec) ||
      candidate.rawDurationSec <= 0
    ) {
      continue;
    }
    const candArtist = normalizeForMatch(candidate.artist);
    const candTitle = normalizeForMatch(stripEditionSuffix(candidate.title));

    const artistScore = tokenOverlapScore(normArtist, candArtist);
    const titleScore = tokenOverlapScore(normTitle, candTitle);
    const combined = artistScore * 0.45 + titleScore * 0.55;

    if (titleScore >= 0.5 && artistScore >= 0.4 && combined > bestScore) {
      bestScore = combined;
      best = candidate;
    }
  }

  return bestScore >= 0.55 ? best : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function queryDeezer(
  artist: string,
  title: string,
  fetchFn: typeof fetch,
): Promise<{ match: CandidateTrack | null; failed: boolean }> {
  const query = `${artist} ${stripEditionSuffix(title)}`.trim();
  const url = `https://api.deezer.com/search?q=${encodeURIComponent(query)}`;

  try {
    const response = await fetchFn(url, {
      headers: { Accept: "application/json" },
    });
    if (!response.ok) {
      return { match: null, failed: true };
    }

    const body: unknown = await response.json();
    if (!isRecord(body) || !Array.isArray(body.data)) {
      return { match: null, failed: false };
    }

    const candidates: CandidateTrack[] = [];
    for (const item of body.data) {
      if (!isRecord(item)) continue;
      const artistObj = item.artist;
      if (
        typeof item.title === "string" &&
        typeof item.duration === "number" &&
        isRecord(artistObj) &&
        typeof artistObj.name === "string"
      ) {
        candidates.push({
          artist: artistObj.name,
          title: item.title,
          rawDurationSec: item.duration,
        });
      }
    }

    return {
      match: pickBestTrackMatch(artist, title, candidates),
      failed: false,
    };
  } catch {
    return { match: null, failed: true };
  }
}

async function queryItunes(
  artist: string,
  title: string,
  fetchFn: typeof fetch,
): Promise<{ match: CandidateTrack | null; failed: boolean }> {
  const query = `${artist} ${stripEditionSuffix(title)}`.trim();
  const url = `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&entity=song&limit=5`;

  try {
    const response = await fetchFn(url, {
      headers: { Accept: "application/json" },
    });
    if (!response.ok) {
      return { match: null, failed: true };
    }

    const body: unknown = await response.json();
    if (!isRecord(body) || !Array.isArray(body.results)) {
      return { match: null, failed: false };
    }

    const candidates: CandidateTrack[] = [];
    for (const item of body.results) {
      if (!isRecord(item)) continue;
      if (
        typeof item.trackName === "string" &&
        typeof item.artistName === "string" &&
        typeof item.trackTimeMillis === "number" &&
        Number.isFinite(item.trackTimeMillis) &&
        item.trackTimeMillis > 0
      ) {
        candidates.push({
          artist: item.artistName,
          title: item.trackName,
          rawDurationSec: item.trackTimeMillis / 1000,
        });
      }
    }

    return {
      match: pickBestTrackMatch(artist, title, candidates),
      failed: false,
    };
  } catch {
    return { match: null, failed: true };
  }
}

export async function fetchSongDuration(
  song: SongLookupInput,
  options: FetchSongDurationOptions = {},
): Promise<FetchSongDurationResult> {
  const fetchFn = options.fetchFn ?? fetch;
  const fetchedAt = (options.nowFn ?? (() => new Date()))().toISOString();

  const deezer = await queryDeezer(song.artist, song.title, fetchFn);
  if (deezer.match) {
    return {
      cacheable: true,
      entry: {
        rank: song.rank,
        artist: song.artist,
        title: song.title,
        durationSec: clampDurationSec(deezer.match.rawDurationSec),
        source: "deezer",
        matchedArtist: deezer.match.artist,
        matchedTitle: deezer.match.title,
        rawDurationSec: Math.round(deezer.match.rawDurationSec),
        fetchedAt,
      },
    };
  }

  const itunes = await queryItunes(song.artist, song.title, fetchFn);
  if (itunes.match) {
    return {
      cacheable: true,
      entry: {
        rank: song.rank,
        artist: song.artist,
        title: song.title,
        durationSec: clampDurationSec(itunes.match.rawDurationSec),
        source: "itunes",
        matchedArtist: itunes.match.artist,
        matchedTitle: itunes.match.title,
        rawDurationSec: Math.round(itunes.match.rawDurationSec),
        fetchedAt,
      },
    };
  }

  return {
    cacheable: !deezer.failed && !itunes.failed,
    entry: {
      rank: song.rank,
      artist: song.artist,
      title: song.title,
      durationSec: DEFAULT_DURATION_SEC,
      source: "default",
      fetchedAt,
    },
  };
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function enrichSongsDurations(
  songs: SongLookupInput[],
  options: EnrichSongsOptions = {},
): Promise<EnrichSongsSummary> {
  const checkpoint: DurationCheckpoint = { ...(options.checkpoint ?? {}) };
  const delayMs = options.delayMs ?? DEFAULT_DELAY_MS;
  const sleepFn = options.sleepFn ?? defaultSleep;

  let fetched = 0;
  let skipped = 0;
  let transientFailures = 0;
  let deezerHits = 0;
  let itunesHits = 0;
  let defaultHits = 0;
  let attempts = 0;

  for (const song of songs) {
    const key = String(song.rank);
    if (Object.prototype.hasOwnProperty.call(checkpoint, key)) {
      skipped += 1;
      continue;
    }
    if (options.limit !== undefined && attempts >= options.limit) {
      break;
    }

    if (attempts > 0 && delayMs > 0) {
      await sleepFn(delayMs);
    }
    attempts += 1;

    const result = await fetchSongDuration(song, {
      fetchFn: options.fetchFn,
      nowFn: options.nowFn,
    });

    if (!result.cacheable) {
      transientFailures += 1;
      continue;
    }

    checkpoint[key] = result.entry;
    fetched += 1;
    if (result.entry.source === "deezer") deezerHits += 1;
    else if (result.entry.source === "itunes") itunesHits += 1;
    else defaultHits += 1;

    if (options.onSave) {
      await options.onSave(checkpoint);
    }
  }

  return {
    checkpoint,
    fetched,
    skipped,
    transientFailures,
    deezerHits,
    itunesHits,
    defaultHits,
  };
}

function readFlagValue(
  argv: string[],
  index: number,
  flag: string,
): { value: string; nextIndex: number } {
  const arg = argv[index] ?? "";
  if (arg.startsWith(`${flag}=`)) {
    return { value: arg.slice(flag.length + 1), nextIndex: index };
  }
  const next = argv[index + 1];
  if (next === undefined) {
    throw new Error(`Missing value for ${flag}`);
  }
  return { value: next, nextIndex: index + 1 };
}

function parseNonNegativeInt(raw: string, flag: string, min: number): number {
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < min) {
    throw new Error(`Invalid ${flag} value "${raw}": expected integer >= ${min}`);
  }
  return parsed;
}

export function parseCliArgs(argv: string[]): CliOptions {
  let limit: number | undefined;
  let delayMs = DEFAULT_DELAY_MS;
  let checkpointPath = DEFAULT_CHECKPOINT_PATH;
  let csvPath = DEFAULT_CSV_PATH;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] ?? "";
    if (arg === "--limit" || arg.startsWith("--limit=")) {
      const { value, nextIndex } = readFlagValue(argv, i, "--limit");
      limit = parseNonNegativeInt(value, "--limit", 1);
      i = nextIndex;
    } else if (arg === "--delay-ms" || arg.startsWith("--delay-ms=")) {
      const { value, nextIndex } = readFlagValue(argv, i, "--delay-ms");
      delayMs = parseNonNegativeInt(value, "--delay-ms", 0);
      i = nextIndex;
    } else if (arg === "--checkpoint" || arg.startsWith("--checkpoint=")) {
      const { value, nextIndex } = readFlagValue(argv, i, "--checkpoint");
      if (!value.trim()) throw new Error("Invalid --checkpoint path");
      checkpointPath = value;
      i = nextIndex;
    } else if (arg === "--csv" || arg.startsWith("--csv=")) {
      const { value, nextIndex } = readFlagValue(argv, i, "--csv");
      if (!value.trim()) throw new Error("Invalid --csv path");
      csvPath = value;
      i = nextIndex;
    } else {
      throw new Error(`Unknown CLI argument: ${arg}`);
    }
  }

  return { limit, delayMs, checkpointPath, csvPath };
}

function parseCheckpointJson(raw: string): DurationCheckpoint {
  const parsed: unknown = JSON.parse(raw);
  if (!isRecord(parsed)) {
    throw new Error("Checkpoint JSON must be an object keyed by song rank");
  }
  const result: DurationCheckpoint = {};
  for (const [key, value] of Object.entries(parsed)) {
    if (
      isRecord(value) &&
      typeof value.rank === "number" &&
      typeof value.artist === "string" &&
      typeof value.title === "string" &&
      typeof value.durationSec === "number" &&
      (value.source === "deezer" ||
        value.source === "itunes" ||
        value.source === "default") &&
      typeof value.fetchedAt === "string"
    ) {
      const entry: SongDurationEntry = {
        rank: value.rank,
        artist: value.artist,
        title: value.title,
        durationSec: value.durationSec,
        source: value.source,
        fetchedAt: value.fetchedAt,
      };
      if (typeof value.matchedArtist === "string") {
        entry.matchedArtist = value.matchedArtist;
      }
      if (typeof value.matchedTitle === "string") {
        entry.matchedTitle = value.matchedTitle;
      }
      if (typeof value.rawDurationSec === "number") {
        entry.rawDurationSec = value.rawDurationSec;
      }
      result[key] = entry;
    }
  }
  return result;
}

async function runCli(argv: string[]): Promise<void> {
  const fs = await import("node:fs/promises");
  const path = await import("node:path");
  const { parseScheduleCsv } = await import(
    "../src/shared/schedule-builder.ts"
  );

  const options = parseCliArgs(argv);
  const csvContent = await fs.readFile(options.csvPath, "utf8");
  const songs = parseScheduleCsv(csvContent);

  let checkpoint: DurationCheckpoint = {};
  try {
    const rawCheckpoint = await fs.readFile(options.checkpointPath, "utf8");
    checkpoint = parseCheckpointJson(rawCheckpoint);
  } catch (error) {
    if (
      !(
        isRecord(error) &&
        "code" in error &&
        error.code === "ENOENT"
      )
    ) {
      throw error;
    }
  }

  const checkpointDir = path.dirname(options.checkpointPath);
  const saveCheckpoint = async (data: DurationCheckpoint): Promise<void> => {
    await fs.mkdir(checkpointDir, { recursive: true });
    const tmpPath = `${options.checkpointPath}.tmp`;
    await fs.writeFile(tmpPath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
    await fs.rename(tmpPath, options.checkpointPath);
  };

  console.log(
    `Enriching durations from ${options.csvPath} (${songs.length} songs, ${Object.keys(checkpoint).length} cached, delay=${options.delayMs}ms${options.limit !== undefined ? `, limit=${options.limit}` : ""})`,
  );

  const summary = await enrichSongsDurations(songs, {
    checkpoint,
    limit: options.limit,
    delayMs: options.delayMs,
    onSave: saveCheckpoint,
  });

  console.log(
    `Done: fetched=${summary.fetched} (deezer=${summary.deezerHits}, itunes=${summary.itunesHits}, default=${summary.defaultHits}), skipped=${summary.skipped}, transientFailures=${summary.transientFailures}, totalCached=${Object.keys(summary.checkpoint).length}`,
  );
}

const isMainModule =
  typeof process !== "undefined" &&
  Array.isArray(process.argv) &&
  typeof process.argv[1] === "string" &&
  import.meta.url.startsWith("file:") &&
  process.argv[1].endsWith("enrich-durations.ts");

if (isMainModule) {
  runCli(process.argv.slice(2)).catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Error: ${message}`);
    process.exitCode = 1;
  });
}
