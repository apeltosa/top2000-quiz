import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  DEFAULT_HOUR_END_OFFSET_SEC,
  DEFAULT_HOUR_START_OFFSET_SEC,
  DEFAULT_SONG_DURATION_SEC,
  DEFAULT_TALK_GAP_SEC,
  type DurationCheckpointLike,
  buildSchedule,
  createDurationLookup,
  generateSeedSql,
  generateTranslationsSeedSql,
  parseScheduleCsv,
} from "../src/shared/schedule-builder.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

const defaultCsvPath = path.join(
  repoRoot,
  "docs",
  "TOP 2000 list - 2026 - NPO_Radio2_Top2000_2026_Schedule_updated_900-1.csv",
);
const defaultOutPath = path.join(repoRoot, "db", "seed.sql");
const defaultTranslationsOutPath = path.join(
  repoRoot,
  "db",
  "seed-translations.sql",
);
const defaultDurationsPath = path.join(repoRoot, "data", "song-durations.json");

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function loadDurationCheckpoint(
  durationsPath: string,
): Record<string, DurationCheckpointLike> {
  if (!fs.existsSync(durationsPath)) {
    return {};
  }
  const parsed: unknown = JSON.parse(fs.readFileSync(durationsPath, "utf8"));
  if (!isRecord(parsed)) {
    throw new Error(
      `Invalid durations checkpoint at ${durationsPath}: expected JSON object`,
    );
  }
  const result: Record<string, DurationCheckpointLike> = {};
  for (const [key, value] of Object.entries(parsed)) {
    if (isRecord(value) && typeof value.durationSec === "number") {
      result[key] = { durationSec: value.durationSec };
    }
  }
  return result;
}

function main(): void {
  const csvPath = process.argv[2] ? path.resolve(process.argv[2]) : defaultCsvPath;
  const outPath = process.argv[3] ? path.resolve(process.argv[3]) : defaultOutPath;
  const durationsPath = process.argv[4]
    ? path.resolve(process.argv[4])
    : defaultDurationsPath;

  const csvText = fs.readFileSync(csvPath, "utf8");
  const rawSongs = parseScheduleCsv(csvText);

  if (rawSongs.length !== 2000) {
    throw new Error(`Expected 2000 songs in CSV, got ${rawSongs.length}`);
  }

  const checkpoint = loadDurationCheckpoint(durationsPath);
  const durationLookup = createDurationLookup(checkpoint);
  let enrichedCount = 0;
  for (const song of rawSongs) {
    if (durationLookup(song) !== undefined) {
      enrichedCount += 1;
    }
  }

  // Leave hourEndOffsetSec omitted so buildSchedule applies DEFAULT_HOUR_END_OFFSET_SEC
  // to regular hours and 0 to the #1 Dec 31 finale hour.
  const scheduledSongs = buildSchedule(rawSongs, {
    defaultDurationSec: DEFAULT_SONG_DURATION_SEC,
    talkGapSec: DEFAULT_TALK_GAP_SEC,
    hourStartOffsetSec: DEFAULT_HOUR_START_OFFSET_SEC,
    durationLookup,
  });
  const sql = generateSeedSql(scheduledSongs);
  const translationsSql = generateTranslationsSeedSql(scheduledSongs);
  const nlCount = scheduledSongs.filter(
    (s) => Boolean(s.questionNl && s.answerNl),
  ).length;

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, sql, "utf8");
  fs.writeFileSync(defaultTranslationsOutPath, translationsSql, "utf8");

  const first = scheduledSongs[0]!;
  const last = scheduledSongs[scheduledSongs.length - 1]!;
  console.log(
    `Generated ${outPath} with ${scheduledSongs.length} songs ` +
      `(nlTranslations: ${nlCount}, enriched: ${enrichedCount}, default ${DEFAULT_SONG_DURATION_SEC}s: ${scheduledSongs.length - enrichedCount}, talkGap: ${DEFAULT_TALK_GAP_SEC}s, hourStartOffset: ${DEFAULT_HOUR_START_OFFSET_SEC}s, hourEndOffset: ${DEFAULT_HOUR_END_OFFSET_SEC}s, ` +
      `first: #${first.rank} ${new Date(first.estimatedStartUtc * 1000).toISOString()}, ` +
      `last: #${last.rank} ${new Date(last.estimatedEndUtc * 1000).toISOString()})`,
  );
  console.log(
    `Generated ${defaultTranslationsOutPath} with ${nlCount} NL translations`,
  );
}

main();
