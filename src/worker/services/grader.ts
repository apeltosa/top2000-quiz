import type { MatchMethod } from "../../shared/types.ts";

export interface GradeResult {
  isCorrect: boolean;
  matchMethod: Exclude<MatchMethod, "ai">;
}

const FUZZY_THRESHOLD = 0.8;
const MIN_FUZZY_LENGTH = 4;
const MIN_PARTIAL_TOKEN_LENGTH = 4;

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

const NUMBER_WORDS: Record<string, string> = {
  zero: "0",
  one: "1",
  two: "2",
  three: "3",
  four: "4",
  five: "5",
  six: "6",
  seven: "7",
  eight: "8",
  nine: "9",
  ten: "10",
  eleven: "11",
  twelve: "12",
  thirteen: "13",
  fourteen: "14",
  fifteen: "15",
  sixteen: "16",
  seventeen: "17",
  eighteen: "18",
  nineteen: "19",
  twenty: "20",
  thirty: "30",
  forty: "40",
  fifty: "50",
  sixty: "60",
  seventy: "70",
  eighty: "80",
  ninety: "90",
};

const STOPWORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "from",
  "into",
  "onto",
  "over",
  "under",
  "about",
  "after",
  "before",
  "that",
  "this",
  "these",
  "those",
  "have",
  "has",
  "had",
  "was",
  "were",
  "been",
  "being",
  "will",
  "would",
  "could",
  "should",
  "their",
  "there",
  "where",
  "which",
  "what",
  "when",
  "while",
  "also",
  "only",
  "very",
  "more",
  "most",
  "some",
  "such",
  "none",
  "they",
  "them",
  "then",
  "than",
  "just",
  "like",
  "made",
  "named",
]);

const UNIT_WORDS = new Set([
  "day",
  "days",
  "week",
  "weeks",
  "month",
  "months",
  "year",
  "years",
  "hour",
  "hours",
  "minute",
  "minutes",
  "second",
  "seconds",
  "track",
  "tracks",
  "song",
  "songs",
  "grammy",
  "grammys",
  "award",
  "awards",
  "album",
  "albums",
  "time",
  "times",
  "point",
  "points",
  "chart",
  "charts",
  "hit",
  "hits",
  "number",
  "numbers",
  "people",
  "person",
  "million",
  "thousand",
  "hundred",
]);

const PAREN_PREFIX_RE =
  /^(?:or|by|played by|performed by|sung by|written by|inspired by|also known as|aka|e\.g\.|i\.e\.)\s+/i;

function foldSpecialChars(input: string): string {
  let out = "";
  for (const ch of input) {
    const mapped = SPECIAL_CHAR_MAP[ch];
    out += mapped !== undefined ? mapped : ch;
  }
  return out;
}

export function normalizeText(input: string): string {
  let text = input.toLowerCase();
  text = foldSpecialChars(text);
  text = text.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  text = text.replace(/[\u2018\u2019\u201A\u201B`]/g, "'");
  text = text.replace(/[\u201C\u201D\u201E\u201F"]/g, " ");
  text = text.replace(/&/g, " and ");
  // Remove apostrophes inside words so "youth's" / "freewheelin'" normalize smoothly
  text = text.replace(/'/g, "");
  text = text.replace(/[^a-z0-9\s]/g, " ");
  text = text.replace(/\s+/g, " ").trim();

  if (text.length === 0) {
    return "";
  }

  const tokens = text
    .split(" ")
    .map((tok) => NUMBER_WORDS[tok] ?? tok);

  text = tokens.join(" ");
  text = text.replace(LEADING_ARTICLES, "").trim();

  return text;
}

function addVariant(set: Set<string>, raw: string): void {
  const normalized = normalizeText(raw);
  if (normalized.length > 0) {
    set.add(normalized);
  }
}

function extractVariants(official: string): Set<string> {
  const variants = new Set<string>();
  const primaryNorm = normalizeText(official);

  const pushRawWithSplits = (raw: string): void => {
    const trimmed = raw.trim();
    if (trimmed.length === 0) return;

    addVariant(variants, trimmed);

    // Slash-delimited alternatives (e.g. "Human / Person")
    if (trimmed.includes("/")) {
      for (const part of trimmed.split("/")) {
        const cleanPart = part.trim().replace(PAREN_PREFIX_RE, "").trim();
        addVariant(variants, cleanPart);
      }
    }

    // Quoted phrases (e.g. `"Ritmo de la Noche"` or `"Panama Express"`)
    const quotedMatches = trimmed.matchAll(/["\u201C]([^"\u201D]+)["\u201D]/g);
    for (const match of quotedMatches) {
      const inner = match[1];
      if (inner) {
        addVariant(variants, inner);
      }
    }
  };

  pushRawWithSplits(official);

  // Extract parenthetical inner segments, outer string without parens, and prefix before first paren
  const parenRegex = /\(([^()]+)\)/g;
  if (parenRegex.test(official)) {
    const withoutParens = official.replace(/\([^()]*\)/g, " ").trim();
    pushRawWithSplits(withoutParens);

    const firstParenIdx = official.indexOf("(");
    if (firstParenIdx > 0) {
      const prefix = official.slice(0, firstParenIdx).trim();
      pushRawWithSplits(prefix);
    }

    for (const match of official.matchAll(/\(([^()]+)\)/g)) {
      const innerRaw = match[1]?.trim() ?? "";
      if (innerRaw.length === 0) continue;

      const strippedInner = innerRaw.replace(PAREN_PREFIX_RE, "").trim();
      pushRawWithSplits(strippedInner);
    }
  }

  // Standalone numeric answer variant for "<number> <unit>" (e.g., "Two days" -> "2")
  for (const candidate of Array.from(variants)) {
    const numUnitMatch = /^(\d+)\s+([a-z]+)$/.exec(candidate);
    if (numUnitMatch) {
      const num = numUnitMatch[1];
      const unit = numUnitMatch[2];
      if (num && unit && UNIT_WORDS.has(unit)) {
        variants.add(num);
      }
    }
  }

  variants.delete(primaryNorm);
  return variants;
}

/**
 * Optimal string alignment (restricted Damerau-Levenshtein) distance:
 * counts insertions, deletions, substitutions, and adjacent transpositions.
 */
function damerauLevenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;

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

function similarity(a: string, b: string): number {
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 1;
  return 1 - damerauLevenshteinDistance(a, b) / maxLen;
}

function matchesSignificantPartial(
  normSubmitted: string,
  candidates: string[],
): boolean {
  const submittedTokens = normSubmitted.split(" ");
  if (submittedTokens.length !== 1) {
    return false;
  }

  const token = submittedTokens[0]!;
  if (
    token.length < MIN_PARTIAL_TOKEN_LENGTH ||
    STOPWORDS.has(token) ||
    UNIT_WORDS.has(token)
  ) {
    return false;
  }

  for (const candidate of candidates) {
    const tokens = candidate.split(" ");
    if (tokens.length < 2 || tokens.length > 4) {
      continue;
    }

    const lastToken = tokens[tokens.length - 1]!;
    if (
      lastToken.length < MIN_PARTIAL_TOKEN_LENGTH ||
      STOPWORDS.has(lastToken) ||
      UNIT_WORDS.has(lastToken)
    ) {
      continue;
    }

    if (token === lastToken) {
      return true;
    }
  }

  return false;
}

export function gradeAnswer(submitted: string, official: string): GradeResult {
  const normSubmitted = normalizeText(submitted);
  const normOfficial = normalizeText(official);

  if (normSubmitted.length === 0 || normOfficial.length === 0) {
    return { isCorrect: false, matchMethod: "none" };
  }

  // 1. Exact normalized match
  if (normSubmitted === normOfficial) {
    return { isCorrect: true, matchMethod: "exact" };
  }

  // 2. Extracted variant match (parenthetical, slash, quoted, leading number)
  const variants = extractVariants(official);
  if (variants.has(normSubmitted)) {
    return { isCorrect: true, matchMethod: "variant" };
  }

  const allCandidates = [normOfficial, ...variants];

  // 3. Fuzzy typo match via Damerau-Levenshtein similarity >= 0.80
  if (normSubmitted.length >= MIN_FUZZY_LENGTH) {
    for (const candidate of allCandidates) {
      if (candidate.length < MIN_FUZZY_LENGTH) {
        continue;
      }
      if (similarity(normSubmitted, candidate) >= FUZZY_THRESHOLD) {
        return { isCorrect: true, matchMethod: "fuzzy" };
      }
    }
  }

  // 4. Significant partial-name / surname token match
  if (matchesSignificantPartial(normSubmitted, allCandidates)) {
    return { isCorrect: true, matchMethod: "partial" };
  }

  return { isCorrect: false, matchMethod: "none" };
}
