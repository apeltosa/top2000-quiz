import type { MatchMethod } from "../../shared/types.ts";
import {
  normalizeText as baseNormalizeText,
  similarityRatio,
  stripLeadingArticle,
} from "../../shared/text-normalize.ts";

export interface GradeResult {
  isCorrect: boolean;
  matchMethod: Exclude<MatchMethod, "ai">;
}

const FUZZY_THRESHOLD = 0.8;
const MIN_FUZZY_LENGTH = 4;
const MIN_PARTIAL_TOKEN_LENGTH = 4;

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
  // Dutch number words (note: "een" is handled contextually in normalizeText so
  // leading indefinite article stripping still works for phrases like "een school shooting").
  nul: "0",
  twee: "2",
  drie: "3",
  vier: "4",
  vijf: "5",
  zes: "6",
  zeven: "7",
  acht: "8",
  negen: "9",
  tien: "10",
  elf: "11",
  twaalf: "12",
  dertien: "13",
  veertien: "14",
  vijftien: "15",
  zestien: "16",
  zeventien: "17",
  achttien: "18",
  negentien: "19",
  twintig: "20",
  dertig: "30",
  veertig: "40",
  vijftig: "50",
  zestig: "60",
  zeventig: "70",
  tachtig: "80",
  negentig: "90",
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
  // Dutch stopwords
  "voor",
  "naar",
  "door",
  "zijn",
  "haar",
  "deze",
  "maar",
  "niet",
  "meer",
  "meest",
  "werd",
  "waren",
  "heeft",
  "hadden",
  "wordt",
  "worden",
  "waarin",
  "waar",
  "welke",
  "welk",
  "zoals",
  "alleen",
  "toen",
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
  // Dutch unit words
  "dag",
  "dagen",
  "week",
  "weken",
  "maand",
  "maanden",
  "jaar",
  "jaren",
  "uur",
  "uren",
  "minuut",
  "minuten",
  "seconde",
  "seconden",
  "nummer",
  "nummers",
  "lied",
  "liedje",
  "liedjes",
  "prijs",
  "prijzen",
  "keer",
  "punt",
  "punten",
  "mensen",
  "persoon",
  "miljoen",
  "duizend",
  "honderd",
]);

const PARTIAL_GENERIC_WORDS = new Set([
  "best",
  "played",
  "band",
  "woman",
  "british",
  "royal",
  "competitive",
  "north",
  "south",
  "east",
  "west",
  "night",
  "school",
  "official",
  "original",
  "first",
  "last",
  "great",
  "good",
  "high",
  "long",
  "real",
  "black",
  "white",
  "blue",
  "green",
  "gold",
  "silver",
  "young",
  "live",
  "dead",
  "love",
  "music",
  "film",
  "movie",
  "radio",
  "world",
  "city",
  "town",
  "life",
  "free",
  "dark",
  "light",
  "single",
  "double",
  "main",
  "side",
  "home",
  "house",
  "room",
  "street",
  "road",
  "name",
  "word",
  "part",
  "play",
  "game",
  "show",
  "star",
  "rock",
  "jazz",
  "soul",
  "folk",
  "punk",
  "funk",
  "disco",
  "blues",
  "country",
  "troubled",
  "academy",
  "pressure",
  "makes",
  "diamonds",
  // Dutch generic words
  "beste",
  "vrouw",
  "nederlands",
  "nederlandse",
  "brits",
  "britse",
  "koninklijk",
  "koninklijke",
  "noord",
  "zuid",
  "oost",
  "west",
  "nacht",
  "officieel",
  "officiele",
  "origineel",
  "originele",
  "eerste",
  "laatste",
  "groot",
  "grote",
  "goed",
  "goede",
  "hoog",
  "hoge",
  "zwart",
  "zwarte",
  "blauw",
  "blauwe",
  "groen",
  "groene",
  "goud",
  "gouden",
  "zilver",
  "zilveren",
  "jong",
  "jonge",
  "liefde",
  "muziek",
  "stad",
  "leven",
  "vrij",
  "vrije",
  "donker",
  "donkere",
  "licht",
  "lichte",
  "huis",
  "straat",
  "naam",
  "woord",
  "deel",
  "spel",
]);

const PAREN_PREFIX_RE =
  /^(?:or|by|played by|performed by|sung by|written by|inspired by|also known as|aka|e\.g\.|i\.e\.|of|door|gespeeld door|uitgevoerd door|gezongen door|geschreven door|geïnspireerd door|geinspireerd door|ook bekend als|bijv\.)\s+/i;

export function normalizeText(input: string): string {
  const base = baseNormalizeText(input);
  if (base.length === 0) {
    return "";
  }

  if (base === "een") {
    return "1";
  }

  const tokens = base.split(" ");
  if (tokens.length === 2 && tokens[0] === "een" && UNIT_WORDS.has(tokens[1]!)) {
    return `1 ${tokens[1]!}`;
  }

  const mapped = tokens
    .map((tok) => NUMBER_WORDS[tok] ?? tok)
    .join(" ");

  return stripLeadingArticle(mapped);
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

export function getAnswerComparisonCandidates(official: string): string[] {
  const normOfficial = normalizeText(official);
  if (normOfficial.length === 0) {
    return [];
  }
  const variants = extractVariants(official);
  return [normOfficial, ...variants].filter((candidate) => candidate.length > 0);
}

function isSignificantPartialToken(token: string): boolean {
  return (
    token.length >= MIN_PARTIAL_TOKEN_LENGTH &&
    !STOPWORDS.has(token) &&
    !UNIT_WORDS.has(token) &&
    !PARTIAL_GENERIC_WORDS.has(token)
  );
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
  if (!isSignificantPartialToken(token)) {
    return false;
  }

  for (const candidate of candidates) {
    const tokens = candidate.split(" ");
    if (tokens.length < 2 || tokens.length > 4) {
      continue;
    }

    const firstToken = tokens[0]!;
    const lastToken = tokens[tokens.length - 1]!;
    if (isSignificantPartialToken(firstToken) && token === firstToken) {
      return true;
    }
    if (isSignificantPartialToken(lastToken) && token === lastToken) {
      return true;
    }
  }

  return false;
}

function foldPhonetic(input: string): string {
  return input.replace(/ph/g, "f");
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

  // 3. Fuzzy typo match via Damerau-Levenshtein similarity >= 0.80 (with ph/f folding)
  if (normSubmitted.length >= MIN_FUZZY_LENGTH) {
    const phoneticSubmitted = foldPhonetic(normSubmitted);
    for (const candidate of allCandidates) {
      if (candidate.length < MIN_FUZZY_LENGTH) {
        continue;
      }
      if (
        similarityRatio(normSubmitted, candidate) >= FUZZY_THRESHOLD ||
        similarityRatio(phoneticSubmitted, foldPhonetic(candidate)) >=
          FUZZY_THRESHOLD
      ) {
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
