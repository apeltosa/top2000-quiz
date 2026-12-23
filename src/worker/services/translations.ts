import type { Language } from "../../shared/types.ts";

export interface SongTranslation {
  question: string;
  answer: string;
}

interface TranslationRow {
  question: string;
  answer: string;
}

export async function getSongTranslation(
  db: D1Database,
  songRank: number,
  lang: Exclude<Language, "en">,
): Promise<SongTranslation | null> {
  const row = await db
    .prepare(
      `SELECT question, answer
       FROM song_translations
       WHERE song_rank = ?1 AND lang = ?2
       LIMIT 1`,
    )
    .bind(songRank, lang)
    .first<TranslationRow>();

  if (!row) {
    return null;
  }

  const question = row.question.trim();
  const answer = row.answer.trim();
  if (question.length === 0 || answer.length === 0) {
    return null;
  }

  return { question, answer };
}
