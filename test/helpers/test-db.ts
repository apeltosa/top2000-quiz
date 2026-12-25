import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";
import type { ScheduledSong } from "../../src/shared/types.ts";
import fullSeedSql from "../../db/seed.sql?raw";

const INSERT_SONG_SQL = `
  INSERT INTO songs (
    rank, artist, title, year,
    date_cet, time_slot_cet, date_eet, time_slot_eet,
    slot_start_utc, slot_end_utc, duration_sec,
    estimated_start_utc, estimated_end_utc,
    difficulty, points, question, answer
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(rank) DO UPDATE SET
    artist = excluded.artist,
    title = excluded.title,
    year = excluded.year,
    date_cet = excluded.date_cet,
    time_slot_cet = excluded.time_slot_cet,
    date_eet = excluded.date_eet,
    time_slot_eet = excluded.time_slot_eet,
    slot_start_utc = excluded.slot_start_utc,
    slot_end_utc = excluded.slot_end_utc,
    duration_sec = excluded.duration_sec,
    estimated_start_utc = excluded.estimated_start_utc,
    estimated_end_utc = excluded.estimated_end_utc,
    difficulty = excluded.difficulty,
    points = excluded.points,
    question = excluded.question,
    answer = excluded.answer
`;

const INSERT_TRANSLATION_SQL = `
  INSERT INTO song_translations (
    song_rank, lang, question, answer, translated_at
  ) VALUES (?, 'nl', ?, ?, 0)
  ON CONFLICT(song_rank, lang) DO UPDATE SET
    question = excluded.question,
    answer = excluded.answer,
    translated_at = excluded.translated_at
`;

export async function applyTestMigrations(
  db: D1Database = env.DB,
): Promise<void> {
  await applyD1Migrations(db, env.TEST_MIGRATIONS);
}

export async function seedSongs(
  songs: ScheduledSong[],
  db: D1Database = env.DB,
): Promise<void> {
  if (songs.length === 0) return;

  const statements = songs.map((song) =>
    db
      .prepare(INSERT_SONG_SQL)
      .bind(
        song.rank,
        song.artist,
        song.title,
        song.year,
        song.dateCet,
        song.timeSlotCet,
        song.dateEet,
        song.timeSlotEet,
        song.slotStartUtc,
        song.slotEndUtc,
        song.durationSec,
        song.estimatedStartUtc,
        song.estimatedEndUtc,
        song.difficulty,
        song.points,
        song.question,
        song.answer,
      ),
  );

  await batchInChunks(db, statements, 100);

  const translationStatements = songs
    .filter((song) => song.questionNl && song.answerNl)
    .map((song) =>
      db
        .prepare(INSERT_TRANSLATION_SQL)
        .bind(song.rank, song.questionNl, song.answerNl),
    );

  if (translationStatements.length > 0) {
    await batchInChunks(db, translationStatements, 100);
  }
}

export async function seedFullSchedule(
  db: D1Database = env.DB,
): Promise<void> {
  const lines = fullSeedSql
    .split(/\r?\n/)
    .map((line: string) => line.trim())
    .filter(
      (line: string) =>
        line.startsWith("INSERT INTO songs") ||
        line.startsWith("INSERT INTO song_translations"),
    );

  const statements = lines.map((sql: string) => db.prepare(sql));
  await batchInChunks(db, statements, 200);
}

async function batchInChunks(
  db: D1Database,
  statements: D1PreparedStatement[],
  chunkSize: number,
): Promise<void> {
  for (let i = 0; i < statements.length; i += chunkSize) {
    const chunk = statements.slice(i, i + chunkSize);
    await db.batch(chunk);
  }
}
