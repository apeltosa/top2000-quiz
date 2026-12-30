import { inferDoublePointsFromAttempt } from "../../shared/double-points.ts";
import { similarityRatio } from "../../shared/text-normalize.ts";
import type {
  Difficulty,
  Language,
  WrapupAward,
  WrapupAwardWinner,
  WrapupBestDay,
  WrapupDifficultyPointsBreakdown,
  WrapupPersonalProgression,
  WrapupPodiumEntry,
  WrapupProgressionPoint,
  WrapupResponse,
  WrapupTypoExample,
} from "../../shared/types.ts";
import { getAnswerComparisonCandidates, normalizeText } from "./grader.ts";

export const SHARP_SHOOTER_MIN_ANSWERS = 10;
export const AI_TYPO_MIN_SIMILARITY = 0.55;
export const MIN_AI_TYPO_LENGTH = 4;
export const MAX_TYPO_EXAMPLES = 3;

interface WrapupPlayerRow {
  player_id: string;
  display_name: string;
  created_at: number;
  total_points: number;
  correct_count: number;
  answered_count: number;
  wrong_count: number;
  speed_bonus_count: number;
  easy_count: number;
  medium_count: number;
  hard_count: number;
  last_correct_at: number | null;
}

interface NameHistoryRow {
  player_id: string;
  old_name: string;
  new_name: string;
  changed_at: number;
}

interface TypoCandidateRow {
  player_id: string;
  song_rank: number;
  submitted_text: string;
  match_method: "fuzzy" | "ai";
  official_answer_en: string;
  official_answer_nl: string | null;
}

interface ProgressionRow {
  song_rank: number;
  points_awarded: number;
  speed_bonus: number;
  submitted_at: number;
  date_cet: string;
  difficulty: Difficulty;
  base_points: number;
}

const WRAPUP_PLAYERS_SQL = `
  SELECT
    p.id AS player_id,
    p.display_name,
    p.created_at,
    COALESCE(SUM(CASE WHEN a.is_correct = 1 THEN a.points_awarded ELSE 0 END), 0) AS total_points,
    COALESCE(SUM(CASE WHEN a.is_correct = 1 THEN 1 ELSE 0 END), 0) AS correct_count,
    COUNT(a.id) AS answered_count,
    COALESCE(SUM(CASE WHEN a.is_correct = 0 THEN 1 ELSE 0 END), 0) AS wrong_count,
    COALESCE(SUM(CASE WHEN a.is_correct = 1 AND a.speed_bonus = 1 THEN 1 ELSE 0 END), 0) AS speed_bonus_count,
    COALESCE(SUM(CASE WHEN a.is_correct = 1 AND s.difficulty = 'Easy' THEN 1 ELSE 0 END), 0) AS easy_count,
    COALESCE(SUM(CASE WHEN a.is_correct = 1 AND s.difficulty = 'Medium' THEN 1 ELSE 0 END), 0) AS medium_count,
    COALESCE(SUM(CASE WHEN a.is_correct = 1 AND s.difficulty = 'Hard' THEN 1 ELSE 0 END), 0) AS hard_count,
    MAX(CASE WHEN a.is_correct = 1 THEN a.submitted_at ELSE NULL END) AS last_correct_at
  FROM players p
  LEFT JOIN answers a
    ON a.player_id = p.id AND a.is_demo = ?1
  LEFT JOIN songs s
    ON s.rank = a.song_rank
  GROUP BY p.id, p.display_name, p.created_at
  ORDER BY
    total_points DESC,
    correct_count DESC,
    CASE WHEN last_correct_at IS NULL THEN 1 ELSE 0 END ASC,
    last_correct_at ASC,
    p.created_at ASC
`;

const NAME_HISTORY_SQL = `
  SELECT player_id, old_name, new_name, changed_at
  FROM player_name_history
  ORDER BY changed_at ASC, id ASC
`;

const TYPO_CANDIDATES_SQL = `
  SELECT
    a.player_id,
    a.song_rank,
    a.submitted_text,
    a.match_method,
    s.answer AS official_answer_en,
    t.answer AS official_answer_nl
  FROM answers a
  INNER JOIN songs s ON s.rank = a.song_rank
  LEFT JOIN song_translations t ON t.song_rank = a.song_rank AND t.lang = 'nl'
  WHERE a.is_demo = ?1 AND a.match_method IN ('fuzzy', 'ai')
  ORDER BY a.submitted_at ASC, a.id ASC
`;

const PLAYER_PROGRESSION_SQL = `
  SELECT
    a.song_rank,
    a.points_awarded,
    a.speed_bonus,
    a.submitted_at,
    s.date_cet,
    s.difficulty,
    s.points AS base_points
  FROM answers a
  INNER JOIN songs s ON s.rank = a.song_rank
  WHERE a.player_id = ?1
    AND a.is_demo = ?2
    AND a.is_correct = 1
    AND a.points_awarded > 0
  ORDER BY a.submitted_at ASC, a.id ASC
`;

export function computeDifficultyBreakdown(
  points: WrapupProgressionPoint[],
): WrapupDifficultyPointsBreakdown {
  const breakdown: WrapupDifficultyPointsBreakdown = {
    Easy: { totalPoints: 0, regularPoints: 0, speedBonusPoints: 0 },
    Medium: { totalPoints: 0, regularPoints: 0, speedBonusPoints: 0 },
    Hard: { totalPoints: 0, regularPoints: 0, speedBonusPoints: 0 },
  };

  for (const pt of points) {
    const speedPts = pt.speedBonus ? Math.floor(pt.pointsAwarded / 2) : 0;
    const regularPts = pt.pointsAwarded - speedPts;
    const slice = breakdown[pt.difficulty];
    slice.totalPoints += pt.pointsAwarded;
    slice.regularPoints += regularPts;
    slice.speedBonusPoints += speedPts;
  }

  return breakdown;
}

function computeBestDay(points: WrapupProgressionPoint[]): WrapupBestDay | null {
  if (points.length === 0) {
    return null;
  }

  const byDay = new Map<string, number>();
  for (const pt of points) {
    byDay.set(pt.dateCet, (byDay.get(pt.dateCet) ?? 0) + pt.pointsAwarded);
  }

  let bestDate = "";
  let bestPts = -1;
  for (const [dateCet, pts] of byDay) {
    if (pts > bestPts || (pts === bestPts && dateCet > bestDate)) {
      bestDate = dateCet;
      bestPts = pts;
    }
  }

  return bestPts > 0 ? { dateCet: bestDate, points: bestPts } : null;
}

export function reconstructNameHistory(
  currentDisplayName: string,
  historyRows: Array<{ old_name: string; new_name: string }>,
): { firstName: string; nameHistory: string[] } {
  if (historyRows.length === 0) {
    return {
      firstName: currentDisplayName,
      nameHistory: [currentDisplayName],
    };
  }

  const names: string[] = [historyRows[0]!.old_name];
  for (const row of historyRows) {
    if (names[names.length - 1] !== row.old_name) {
      names.push(row.old_name);
    }
    names.push(row.new_name);
  }

  if (names[names.length - 1] !== currentDisplayName) {
    names.push(currentDisplayName);
  }

  return {
    firstName: names[0]!,
    nameHistory: names,
  };
}

export function isAiAnswerTypo(
  submittedText: string,
  officialEn: string,
  officialNl: string | null,
): boolean {
  const normSubmitted = normalizeText(submittedText);
  if (normSubmitted.length < MIN_AI_TYPO_LENGTH) {
    return false;
  }

  const candidates = [
    ...getAnswerComparisonCandidates(officialEn),
    ...(officialNl ? getAnswerComparisonCandidates(officialNl) : []),
  ];

  let bestSimilarity = 0;
  for (const candidate of candidates) {
    if (candidate.length < MIN_AI_TYPO_LENGTH) {
      continue;
    }
    const ratio = similarityRatio(normSubmitted, candidate);
    if (ratio > bestSimilarity) {
      bestSimilarity = ratio;
    }
  }

  return bestSimilarity >= AI_TYPO_MIN_SIMILARITY && bestSimilarity < 1;
}

function toAwardWinner(
  row: WrapupPlayerRow,
  firstName: string,
  statValue: number,
  examples?: WrapupTypoExample[],
): WrapupAwardWinner {
  return {
    playerId: row.player_id,
    displayName: row.display_name,
    firstName,
    statValue,
    answeredCount: row.answered_count,
    correctCount: row.correct_count,
    ...(examples && examples.length > 0 ? { examples } : {}),
  };
}

function pickMaxWinners(
  rows: WrapupPlayerRow[],
  getValue: (row: WrapupPlayerRow) => number,
  getFirstName: (playerId: string, fallback: string) => string,
  getExamples?: (playerId: string) => WrapupTypoExample[] | undefined,
): WrapupAwardWinner[] {
  let maxVal = 0;
  for (const row of rows) {
    const val = getValue(row);
    if (val > maxVal) {
      maxVal = val;
    }
  }
  if (maxVal <= 0) {
    return [];
  }
  return rows
    .filter((row) => getValue(row) === maxVal)
    .map((row) =>
      toAwardWinner(
        row,
        getFirstName(row.player_id, row.display_name),
        maxVal,
        getExamples?.(row.player_id),
      ),
    );
}

export async function computeWrapupData(params: {
  db: D1Database;
  isDemo: boolean;
  lang: Language;
  isPreview: boolean;
  generatedAtUtc: number;
  broadcastStartUtc: number | null;
  broadcastEndUtc: number | null;
  playerId?: string | null;
}): Promise<WrapupResponse> {
  const isDemoInt: 0 | 1 = params.isDemo ? 1 : 0;
  const cleanPlayerId = params.playerId?.trim() || null;

  const statements: D1PreparedStatement[] = [
    params.db.prepare(WRAPUP_PLAYERS_SQL).bind(isDemoInt),
    params.db.prepare(NAME_HISTORY_SQL),
    params.db.prepare(TYPO_CANDIDATES_SQL).bind(isDemoInt),
  ];
  if (cleanPlayerId !== null) {
    statements.push(
      params.db.prepare(PLAYER_PROGRESSION_SQL).bind(cleanPlayerId, isDemoInt),
    );
  }

  const batchResults = await params.db.batch(statements);
  const playersResult = batchResults[0];
  const historyResult = batchResults[1];
  const typoResult = batchResults[2];
  const progressionResult = cleanPlayerId !== null ? batchResults[3] : undefined;

  const playerRows = (playersResult?.results ?? []) as WrapupPlayerRow[];
  const historyRows = (historyResult?.results ?? []) as NameHistoryRow[];
  const typoRows = (typoResult?.results ?? []) as TypoCandidateRow[];
  const progressionRows = (progressionResult?.results ?? []) as ProgressionRow[];

  const historyByPlayer = new Map<string, Array<{ old_name: string; new_name: string }>>();
  for (const row of historyRows) {
    let list = historyByPlayer.get(row.player_id);
    if (!list) {
      list = [];
      historyByPlayer.set(row.player_id, list);
    }
    list.push({ old_name: row.old_name, new_name: row.new_name });
  }

  const resolvedNames = new Map<string, { firstName: string; nameHistory: string[] }>();
  for (const row of playerRows) {
    const reconstructed = reconstructNameHistory(
      row.display_name,
      historyByPlayer.get(row.player_id) ?? [],
    );
    resolvedNames.set(row.player_id, reconstructed);
  }

  const getFirstName = (playerId: string, fallback: string): string =>
    resolvedNames.get(playerId)?.firstName ?? fallback;

  let totalAnswers = 0;
  let totalCorrect = 0;
  let totalSpeedBonuses = 0;
  for (const row of playerRows) {
    totalAnswers += row.answered_count;
    totalCorrect += row.correct_count;
    totalSpeedBonuses += row.speed_bonus_count;
  }

  const podium: WrapupPodiumEntry[] = playerRows
    .slice(0, 3)
    .map((row, index) => {
      const names = resolvedNames.get(row.player_id) ?? {
        firstName: row.display_name,
        nameHistory: [row.display_name],
      };
      return {
        rank: (index + 1) as 1 | 2 | 3,
        playerId: row.player_id,
        displayName: row.display_name,
        firstName: names.firstName,
        nameHistory: names.nameHistory,
        totalPoints: row.total_points,
        correctCount: row.correct_count,
        answeredCount: row.answered_count,
        easyCount: row.easy_count,
        mediumCount: row.medium_count,
        hardCount: row.hard_count,
      };
    });

  // 1. Fastest Draw: most speed-bonus correct answers
  const fastestDraw: WrapupAward = {
    id: "fastest_draw",
    winners: pickMaxWinners(playerRows, (r) => r.speed_bonus_count, getFirstName),
  };

  // 2. Sharp Shooter: highest correct/answered ratio (min 10 answers if anyone reached 10, else >= 1)
  const threshold = playerRows.some((r) => r.answered_count >= SHARP_SHOOTER_MIN_ANSWERS)
    ? SHARP_SHOOTER_MIN_ANSWERS
    : 1;
  const eligibleShooters = playerRows.filter(
    (r) => r.answered_count >= threshold && r.correct_count > 0,
  );
  let sharpShooterWinners: WrapupAwardWinner[] = [];
  if (eligibleShooters.length > 0) {
    let bestShooters: WrapupPlayerRow[] = [eligibleShooters[0]!];
    for (let i = 1; i < eligibleShooters.length; i += 1) {
      const candidate = eligibleShooters[i]!;
      const leader = bestShooters[0]!;
      // Exact integer cross-multiplication avoids floating-point rounding bugs.
      const diff =
        candidate.correct_count * leader.answered_count -
        leader.correct_count * candidate.answered_count;
      if (diff > 0) {
        bestShooters = [candidate];
      } else if (diff === 0) {
        bestShooters.push(candidate);
      }
    }
    const maxCorrect = Math.max(...bestShooters.map((r) => r.correct_count));
    sharpShooterWinners = bestShooters
      .filter((r) => r.correct_count === maxCorrect)
      .map((row) => {
        const accuracyPct =
          Math.round((row.correct_count / row.answered_count) * 1000) / 10;
        return toAwardWinner(
          row,
          getFirstName(row.player_id, row.display_name),
          accuracyPct,
        );
      });
  }
  const sharpShooter: WrapupAward = {
    id: "sharp_shooter",
    winners: sharpShooterWinners,
    minAnswersThreshold: threshold,
  };

  // 3. True Grit: most total answers submitted
  const trueGrit: WrapupAward = {
    id: "true_grit",
    winners: pickMaxWinners(playerRows, (r) => r.answered_count, getFirstName),
  };

  // 4. Storm Trooper: most typos (fuzzy matches + high-similarity AI matches)
  const typoCountByPlayer = new Map<string, number>();
  const typoExamplesByPlayer = new Map<string, WrapupTypoExample[]>();
  for (const candidate of typoRows) {
    const isTypo =
      candidate.match_method === "fuzzy" ||
      (candidate.match_method === "ai" &&
        isAiAnswerTypo(
          candidate.submitted_text,
          candidate.official_answer_en,
          candidate.official_answer_nl,
        ));
    if (!isTypo) {
      continue;
    }

    typoCountByPlayer.set(
      candidate.player_id,
      (typoCountByPlayer.get(candidate.player_id) ?? 0) + 1,
    );

    let examples = typoExamplesByPlayer.get(candidate.player_id);
    if (!examples) {
      examples = [];
      typoExamplesByPlayer.set(candidate.player_id, examples);
    }
    if (examples.length < MAX_TYPO_EXAMPLES) {
      const officialAnswer =
        params.lang === "nl" && candidate.official_answer_nl
          ? candidate.official_answer_nl
          : candidate.official_answer_en;
      examples.push({
        submittedText: candidate.submitted_text,
        officialAnswer,
        songRank: candidate.song_rank,
      });
    }
  }

  const stormTrooper: WrapupAward = {
    id: "storm_trooper",
    winners: pickMaxWinners(
      playerRows,
      (r) => typoCountByPlayer.get(r.player_id) ?? 0,
      getFirstName,
      (playerId) => typoExamplesByPlayer.get(playerId),
    ),
  };

  let personalProgression: WrapupPersonalProgression | null = null;
  if (cleanPlayerId !== null) {
    const playerIndex = playerRows.findIndex((r) => r.player_id === cleanPlayerId);
    if (playerIndex !== -1) {
      const playerRow = playerRows[playerIndex]!;
      let cumulativePoints = 0;
      const points: WrapupProgressionPoint[] = progressionRows.map((row) => {
        cumulativePoints += row.points_awarded;
        const speedBonus = row.speed_bonus === 1;
        const doublePoints = inferDoublePointsFromAttempt({
          basePoints: row.base_points,
          isCorrect: true,
          pointsAwarded: row.points_awarded,
          speedBonus,
        });
        return {
          songRank: row.song_rank,
          submittedAt: row.submitted_at,
          pointsAwarded: row.points_awarded,
          cumulativePoints,
          speedBonus,
          doublePoints,
          dateCet: row.date_cet,
          difficulty: row.difficulty,
        };
      });

      personalProgression = {
        playerId: playerRow.player_id,
        displayName: playerRow.display_name,
        rank: playerIndex + 1,
        totalPlayers: playerRows.length,
        totalPoints: playerRow.total_points,
        correctCount: playerRow.correct_count,
        answeredCount: playerRow.answered_count,
        speedBonusCount: playerRow.speed_bonus_count,
        bestDay: computeBestDay(points),
        difficultyBreakdown: computeDifficultyBreakdown(points),
        points,
      };
    }
  }

  return {
    available: true,
    isPreview: params.isPreview,
    isMock: false,
    generatedAtUtc: params.generatedAtUtc,
    broadcastStartUtc: params.broadcastStartUtc,
    broadcastEndUtc: params.broadcastEndUtc,
    summary: {
      totalPlayers: playerRows.length,
      totalAnswers,
      totalCorrect,
      totalSpeedBonuses,
    },
    podium,
    awards: {
      fastestDraw,
      sharpShooter,
      trueGrit,
      stormTrooper,
    },
    personalProgression,
  };
}

function buildMockProgressionPoints(): WrapupProgressionPoint[] {
  // Dec 25–31, 2026 (CET = UTC+1) sample curve summing to exactly 298 points
  // with a noticeable Final Day (Dec 31) double-points surge.
  const raw: Array<{
    day: number;
    hourCet: number;
    minute: number;
    songRank: number;
    pointsAwarded: number;
    speedBonus: boolean;
    doublePoints: boolean;
    difficulty: Difficulty;
  }> = [
    { day: 25, hourCet: 1, minute: 12, songRank: 1995, pointsAwarded: 2, speedBonus: false, doublePoints: false, difficulty: "Easy" },
    { day: 25, hourCet: 10, minute: 28, songRank: 1890, pointsAwarded: 6, speedBonus: true, doublePoints: false, difficulty: "Hard" },
    { day: 25, hourCet: 14, minute: 41, songRank: 1838, pointsAwarded: 6, speedBonus: false, doublePoints: false, difficulty: "Hard" },
    { day: 25, hourCet: 19, minute: 18, songRank: 1775, pointsAwarded: 8, speedBonus: true, doublePoints: false, difficulty: "Medium" },
    { day: 26, hourCet: 9, minute: 5, songRank: 1620, pointsAwarded: 6, speedBonus: false, doublePoints: false, difficulty: "Hard" },
    { day: 26, hourCet: 13, minute: 44, songRank: 1564, pointsAwarded: 10, speedBonus: true, doublePoints: false, difficulty: "Medium" },
    { day: 26, hourCet: 18, minute: 22, songRank: 1502, pointsAwarded: 8, speedBonus: false, doublePoints: false, difficulty: "Medium" },
    { day: 26, hourCet: 22, minute: 35, songRank: 1448, pointsAwarded: 6, speedBonus: false, doublePoints: false, difficulty: "Easy" },
    { day: 27, hourCet: 10, minute: 19, songRank: 1320, pointsAwarded: 10, speedBonus: true, doublePoints: false, difficulty: "Hard" },
    { day: 27, hourCet: 14, minute: 52, songRank: 1265, pointsAwarded: 8, speedBonus: false, doublePoints: false, difficulty: "Medium" },
    { day: 27, hourCet: 19, minute: 31, songRank: 1200, pointsAwarded: 10, speedBonus: false, doublePoints: false, difficulty: "Hard" },
    { day: 27, hourCet: 23, minute: 8, songRank: 1146, pointsAwarded: 6, speedBonus: true, doublePoints: false, difficulty: "Easy" },
    { day: 28, hourCet: 11, minute: 14, songRank: 1012, pointsAwarded: 10, speedBonus: false, doublePoints: false, difficulty: "Medium" },
    { day: 28, hourCet: 15, minute: 27, songRank: 960, pointsAwarded: 12, speedBonus: true, doublePoints: false, difficulty: "Hard" },
    { day: 28, hourCet: 20, minute: 45, songRank: 892, pointsAwarded: 8, speedBonus: false, doublePoints: false, difficulty: "Easy" },
    { day: 29, hourCet: 9, minute: 38, songRank: 760, pointsAwarded: 10, speedBonus: true, doublePoints: false, difficulty: "Medium" },
    { day: 29, hourCet: 14, minute: 11, songRank: 702, pointsAwarded: 12, speedBonus: false, doublePoints: false, difficulty: "Hard" },
    { day: 29, hourCet: 18, minute: 49, songRank: 642, pointsAwarded: 10, speedBonus: false, doublePoints: false, difficulty: "Medium" },
    { day: 29, hourCet: 22, minute: 16, songRank: 588, pointsAwarded: 8, speedBonus: true, doublePoints: false, difficulty: "Easy" },
    { day: 30, hourCet: 10, minute: 42, songRank: 455, pointsAwarded: 12, speedBonus: false, doublePoints: false, difficulty: "Hard" },
    { day: 30, hourCet: 15, minute: 17, songRank: 394, pointsAwarded: 10, speedBonus: true, doublePoints: false, difficulty: "Medium" },
    { day: 30, hourCet: 20, minute: 3, songRank: 328, pointsAwarded: 12, speedBonus: false, doublePoints: false, difficulty: "Hard" },
    { day: 30, hourCet: 23, minute: 24, songRank: 279, pointsAwarded: 8, speedBonus: false, doublePoints: false, difficulty: "Easy" },
    // Final Day 2× surge on Dec 31 (100 points)
    { day: 31, hourCet: 9, minute: 22, songRank: 198, pointsAwarded: 16, speedBonus: false, doublePoints: true, difficulty: "Easy" },
    { day: 31, hourCet: 12, minute: 47, songRank: 152, pointsAwarded: 20, speedBonus: true, doublePoints: true, difficulty: "Medium" },
    { day: 31, hourCet: 16, minute: 15, songRank: 104, pointsAwarded: 18, speedBonus: false, doublePoints: true, difficulty: "Hard" },
    { day: 31, hourCet: 19, minute: 39, songRank: 58, pointsAwarded: 24, speedBonus: true, doublePoints: true, difficulty: "Hard" },
    { day: 31, hourCet: 22, minute: 54, songRank: 12, pointsAwarded: 22, speedBonus: true, doublePoints: true, difficulty: "Easy" },
  ];

  let cumulativePoints = 0;
  return raw.map((item) => {
    cumulativePoints += item.pointsAwarded;
    const submittedAt =
      Date.UTC(2026, 11, item.day, item.hourCet - 1, item.minute, 0) / 1000;
    const dateCet = `2026-12-${String(item.day).padStart(2, "0")}`;
    return {
      songRank: item.songRank,
      submittedAt,
      pointsAwarded: item.pointsAwarded,
      cumulativePoints,
      speedBonus: item.speedBonus,
      doublePoints: item.doublePoints,
      dateCet,
      difficulty: item.difficulty,
    };
  });
}

export function buildMockWrapupData(params: {
  lang: Language;
  generatedAtUtc: number;
  broadcastStartUtc: number | null;
  broadcastEndUtc: number | null;
}): WrapupResponse {
  const isNl = params.lang === "nl";
  const broadcastStartUtc =
    params.broadcastStartUtc ?? Date.UTC(2026, 11, 24, 23, 0, 0) / 1000;
  const broadcastEndUtc =
    params.broadcastEndUtc ?? Date.UTC(2026, 11, 31, 23, 0, 0) / 1000;
  const mockPoints = buildMockProgressionPoints();

  return {
    available: true,
    isPreview: true,
    isMock: true,
    generatedAtUtc: params.generatedAtUtc,
    broadcastStartUtc,
    broadcastEndUtc,
    summary: {
      totalPlayers: 12,
      totalAnswers: 846,
      totalCorrect: 612,
      totalSpeedBonuses: 148,
    },
    podium: [
      {
        rank: 1,
        playerId: "mock-player-1",
        displayName: "Freddie Forever",
        firstName: "Anna",
        nameHistory: [
          "Anna",
          "Queen Fan",
          "Bohemian Queen",
          "Top2000 Champion?",
          "Freddie Forever",
        ],
        totalPoints: 342,
        correctCount: 142,
        answeredCount: 168,
        easyCount: 64,
        mediumCount: 48,
        hardCount: 30,
      },
      {
        rank: 2,
        playerId: "mock-player-2",
        displayName: "Disco Dan",
        firstName: "Daan",
        nameHistory: ["Daan", "Vinyl Daan", "Saturday Night", "Disco Dan"],
        totalPoints: 298,
        correctCount: 126,
        answeredCount: 159,
        easyCount: 58,
        mediumCount: 44,
        hardCount: 24,
      },
      {
        rank: 3,
        playerId: "mock-player-3",
        displayName: "Bowie Stardust",
        firstName: "Bowie Stardust",
        nameHistory: ["Bowie Stardust"],
        totalPoints: 274,
        correctCount: 118,
        answeredCount: 141,
        easyCount: 55,
        mediumCount: 41,
        hardCount: 22,
      },
    ],
    awards: {
      fastestDraw: {
        id: "fastest_draw",
        winners: [
          {
            playerId: "mock-player-2",
            displayName: "Disco Dan",
            firstName: "Daan",
            statValue: 41,
            answeredCount: 159,
            correctCount: 126,
          },
        ],
      },
      sharpShooter: {
        id: "sharp_shooter",
        minAnswersThreshold: 10,
        winners: [
          {
            playerId: "mock-player-4",
            displayName: "Precision Petra",
            firstName: "Petra",
            statValue: 95.6,
            answeredCount: 68,
            correctCount: 65,
          },
        ],
      },
      trueGrit: {
        id: "true_grit",
        winners: [
          {
            playerId: "mock-player-1",
            displayName: "Freddie Forever",
            firstName: "Anna",
            statValue: 168,
            answeredCount: 168,
            correctCount: 142,
          },
        ],
      },
      stormTrooper: {
        id: "storm_trooper",
        winners: [
          {
            playerId: "mock-player-5",
            displayName: "Sneltoets Sam",
            firstName: "Sam",
            statValue: 19,
            answeredCount: 112,
            correctCount: 74,
            examples: isNl
              ? [
                  {
                    submittedText: "Saxofone",
                    officialAnswer: "Saxofoon (gespeeld door Curtis Amy)",
                    songRank: 2000,
                  },
                  {
                    submittedText: "Bohemien Rapsody",
                    officialAnswer: "Bohemian Rhapsody",
                    songRank: 1,
                  },
                  {
                    submittedText: "De Nederlanen",
                    officialAnswer: "Nederland",
                    songRank: 1996,
                  },
                ]
              : [
                  {
                    submittedText: "Saxafone",
                    officialAnswer: "Saxophone (played by Curtis Amy)",
                    songRank: 2000,
                  },
                  {
                    submittedText: "Bohemien Rapsody",
                    officialAnswer: "Bohemian Rhapsody",
                    songRank: 1,
                  },
                  {
                    submittedText: "The Nethrlands",
                    officialAnswer: "The Netherlands",
                    songRank: 1996,
                  },
                ],
          },
        ],
      },
    },
    personalProgression: {
      playerId: "mock-player-2",
      displayName: "Disco Dan",
      rank: 2,
      totalPlayers: 12,
      totalPoints: 298,
      correctCount: 126,
      answeredCount: 159,
      speedBonusCount: 41,
      bestDay: computeBestDay(mockPoints),
      difficultyBreakdown: computeDifficultyBreakdown(mockPoints),
      points: mockPoints,
    },
  };
}
