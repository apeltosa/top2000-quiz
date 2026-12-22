import type { Language } from "../../shared/types.ts";
import { errorMessage, logWarn } from "../utils/log.ts";
import { AI_JUDGE_MODEL, type AiJudgeBinding } from "./ai-judge.ts";

export const TRANSLATION_MODEL = AI_JUDGE_MODEL;
export const TRANSLATION_TIMEOUT_MS = 5000;

export interface SongTranslation {
  question: string;
  answer: string;
}

export interface TranslateSongInput {
  db: D1Database;
  ai: AiJudgeBinding | undefined;
  songRank: number;
  lang: Language;
  artist: string;
  title: string;
  question: string;
  answer: string;
  nowSec: number;
  timeoutMs?: number;
}

export interface TranslateSongResult extends SongTranslation {
  translated: boolean;
}

interface TranslationRow {
  question: string;
  answer: string;
}

const SYSTEM_PROMPT = [
  "You are a native Dutch music trivia translator for the NPO Radio 2 Top 2000 Quiz.",
  "Translate both the trivia question and the official answer from English into natural, idiomatic Dutch.",
  "Keep artist names, band names, song titles, album titles, film titles, and people's proper names unchanged.",
  "Use standard Dutch exonyms for countries and cities where appropriate (e.g. Nederland, België, Moskou, Verenigde Staten).",
  "Preserve parenthetical details and slash-separated alternatives in the answer.",
  'Respond with ONLY a strict JSON object: {"question": "...", "answer": "..."}.',
].join(" ");

function buildMessages(input: {
  artist: string;
  title: string;
  question: string;
  answer: string;
}): Array<{ role: "system" | "user"; content: string }> {
  const userContent = [
    `Song: ${input.artist} - ${input.title}`,
    `Question: ${input.question}`,
    `Answer: ${input.answer}`,
    'Return only JSON: {"question": "...", "answer": "..."}.',
  ].join("\n");

  return [
    { role: "system", content: SYSTEM_PROMPT },
    { role: "user", content: userContent },
  ];
}

function extractTranslationObject(value: unknown): SongTranslation | null {
  if (typeof value === "object" && value !== null) {
    const record = value as { question?: unknown; answer?: unknown };
    if (
      typeof record.question === "string" &&
      typeof record.answer === "string"
    ) {
      const question = record.question.trim();
      const answer = record.answer.trim();
      if (question.length > 0 && answer.length > 0) {
        return { question, answer };
      }
    }
  }
  return null;
}

function tryParseTranslationObject(candidate: string): SongTranslation | null {
  try {
    const parsed: unknown = JSON.parse(candidate.trim());
    return extractTranslationObject(parsed);
  } catch {
    return null;
  }
}

function parseJsonTranslation(text: string): SongTranslation | null {
  const trimmed = text.trim();
  if (trimmed.length === 0) {
    return null;
  }

  const direct = tryParseTranslationObject(trimmed);
  if (direct !== null) {
    return direct;
  }

  // Handle JSON wrapped in markdown code fences
  const fenceMatch = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  if (fenceMatch && fenceMatch[1]) {
    const fenced = tryParseTranslationObject(fenceMatch[1]);
    if (fenced !== null) {
      return fenced;
    }
  }

  // Handle JSON object embedded in surrounding prose
  for (const objectMatch of trimmed.matchAll(/\{[\s\S]*?\}/g)) {
    const embedded = tryParseTranslationObject(objectMatch[0]);
    if (embedded !== null) {
      return embedded;
    }
  }

  logWarn("translator_malformed_output", { outputLength: trimmed.length });
  return null;
}

function parseTranslatorOutput(output: unknown): SongTranslation | null {
  if (typeof output === "string") {
    return parseJsonTranslation(output);
  }

  if (typeof output === "object" && output !== null) {
    if ("response" in output) {
      const response = (output as { response: unknown }).response;
      if (typeof response === "string") {
        return parseJsonTranslation(response);
      }
      const nestedObj = extractTranslationObject(response);
      if (nestedObj !== null) {
        return nestedObj;
      }
    }

    const directObj = extractTranslationObject(output);
    if (directObj !== null) {
      return directObj;
    }
  }

  return null;
}

export async function getCachedSongTranslation(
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

export async function getOrTranslateSongTrivia(
  params: TranslateSongInput,
): Promise<TranslateSongResult> {
  const {
    db,
    ai,
    songRank,
    lang,
    artist,
    title,
    question,
    answer,
    nowSec,
    timeoutMs = TRANSLATION_TIMEOUT_MS,
  } = params;

  if (lang === "en") {
    return { question, answer, translated: false };
  }

  const cached = await getCachedSongTranslation(db, songRank, lang);
  if (cached !== null) {
    return {
      question: cached.question,
      answer: cached.answer,
      translated: true,
    };
  }

  if (!ai || typeof ai.run !== "function") {
    return { question, answer, translated: false };
  }

  const messages = buildMessages({ artist, title, question, answer });
  let aiPromise: Promise<unknown>;
  try {
    aiPromise = Promise.resolve(
      ai.run(TRANSLATION_MODEL, {
        messages,
        temperature: 0,
        max_tokens: 320,
      }),
    );
  } catch (err) {
    logWarn("translator_sync_error", { songRank, lang, error: errorMessage(err) });
    return { question, answer, translated: false };
  }

  const guardedAiPromise = aiPromise.catch((err) => {
    logWarn("translator_async_error", { songRank, lang, error: errorMessage(err) });
    return null;
  });

  const timeoutToken = Symbol("translator_timeout");
  let timerId: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<typeof timeoutToken>((resolve) => {
    timerId = setTimeout(() => resolve(timeoutToken), timeoutMs);
  });

  let parsed: SongTranslation | null = null;
  try {
    const result = await Promise.race([guardedAiPromise, timeoutPromise]);
    if (result === timeoutToken) {
      logWarn("translator_timeout", { songRank, lang, timeoutMs });
      return { question, answer, translated: false };
    }
    if (result === null) {
      return { question, answer, translated: false };
    }
    parsed = parseTranslatorOutput(result);
  } finally {
    if (timerId !== undefined) {
      clearTimeout(timerId);
    }
  }

  if (parsed === null) {
    return { question, answer, translated: false };
  }

  try {
    await db
      .prepare(
        `INSERT OR IGNORE INTO song_translations (song_rank, lang, question, answer, translated_at)
         VALUES (?1, ?2, ?3, ?4, ?5)`,
      )
      .bind(songRank, lang, parsed.question, parsed.answer, nowSec)
      .run();
  } catch (err) {
    logWarn("translator_cache_write_error", {
      songRank,
      lang,
      error: errorMessage(err),
    });
  }

  return {
    question: parsed.question,
    answer: parsed.answer,
    translated: true,
  };
}
