import { MAX_ANSWER_LENGTH } from "./constants.ts";

const SPECIAL_CHAR_MAP: Record<string, string> = {
  ø: "o",
  ß: "ss",
  æ: "ae",
  œ: "oe",
  đ: "d",
  ð: "d",
  þ: "th",
  ł: "l",
  ı: "i",
};

const LEADING_ARTICLES = /^(?:the|a|an|de|het|een)\s+/;

export function foldSpecialChars(input: string): string {
  let out = "";
  for (const ch of input) {
    const mapped = SPECIAL_CHAR_MAP[ch];
    out += mapped !== undefined ? mapped : ch;
  }
  return out;
}

/**
 * Shared text normalization: lowercase, fold non-NFD characters (ø, ß, æ, œ,
 * đ, ð, þ, ł, ı), strip diacritics, replace `&` with `and`, drop apostrophes,
 * collapse punctuation/whitespace to single spaces.
 */
export function normalizeText(input: string): string {
  let text = input.toLowerCase();
  text = foldSpecialChars(text);
  text = text.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  text = text.replace(/[\u2018\u2019\u201A\u201B`´]/g, "'");
  text = text.replace(/[\u201C\u201D\u201E\u201F"]/g, " ");
  text = text.replace(/&/g, " and ");
  text = text.replace(/'/g, "");
  text = text.replace(/[^a-z0-9\s]/g, " ");
  text = text.replace(/\s+/g, " ").trim();
  return text;
}

export function stripLeadingArticle(normalized: string): string {
  return normalized.replace(LEADING_ARTICLES, "").trim();
}

/**
 * Optimal string alignment (restricted Damerau-Levenshtein) distance:
 * counts insertions, deletions, substitutions, and adjacent transpositions.
 * Returns `Infinity` if either input exceeds `maxLen` to bound O(m*n) cost.
 */
export function damerauLevenshteinDistance(
  a: string,
  b: string,
  maxLen: number = MAX_ANSWER_LENGTH,
): number {
  const m = a.length;
  const n = b.length;

  if (m > maxLen || n > maxLen) {
    return Number.POSITIVE_INFINITY;
  }

  const dp: number[][] = Array.from({ length: m + 1 }, () =>
    new Array<number>(n + 1).fill(0),
  );

  for (let i = 0; i <= m; i += 1) {
    dp[i]![0] = i;
  }
  for (let j = 0; j <= n; j += 1) {
    dp[0]![j] = j;
  }

  for (let i = 1; i <= m; i += 1) {
    const row = dp[i]!;
    const prevRow = dp[i - 1]!;
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let best = Math.min(
        prevRow[j]! + 1, // deletion
        row[j - 1]! + 1, // insertion
        prevRow[j - 1]! + cost, // substitution
      );

      if (
        i > 1 &&
        j > 1 &&
        a[i - 1] === b[j - 2] &&
        a[i - 2] === b[j - 1]
      ) {
        best = Math.min(best, dp[i - 2]![j - 2]! + 1); // transposition
      }

      row[j] = best;
    }
  }

  return dp[m]![n]!;
}

export function similarityRatio(
  a: string,
  b: string,
  maxLen: number = MAX_ANSWER_LENGTH,
): number {
  const maxInputLen = Math.max(a.length, b.length);
  if (maxInputLen === 0) return 1;
  const distance = damerauLevenshteinDistance(a, b, maxLen);
  if (!Number.isFinite(distance)) return 0;
  return 1 - distance / maxInputLen;
}
