export type Language = "en" | "nl";

export const DEFAULT_LANGUAGE: Language = "en";

export type Difficulty = "Easy" | "Medium" | "Hard";

export type Points = 1 | 2 | 3;

export type BroadcastStatus =
  | "playing"
  | "intermission"
  | "pre_broadcast"
  | "post_broadcast";

export type CurrentSource = "live" | "schedule" | "preview";

export type MatchMethod =
  | "exact"
  | "variant"
  | "fuzzy"
  | "partial"
  | "ai"
  | "none";

export interface RawCsvSong {
  rank: number;
  artist: string;
  title: string;
  year: number;
  dateCet: string;
  timeSlotCet: string;
  dateEet: string;
  timeSlotEet: string;
  difficulty: Difficulty;
  question: string;
  answer: string;
  questionNl?: string;
  answerNl?: string;
}

export interface ScheduledSong extends RawCsvSong {
  points: Points;
  slotStartUtc: number;
  slotEndUtc: number;
  durationSec: number;
  estimatedStartUtc: number;
  estimatedEndUtc: number;
}

export interface PublicSong {
  rank: number;
  artist: string;
  title: string;
  year: number;
  dateCet: string;
  timeSlotCet: string;
  dateEet: string;
  timeSlotEet: string;
  slotStartUtc: number;
  slotEndUtc: number;
  durationSec: number;
  estimatedStartUtc: number;
  estimatedEndUtc: number;
  difficulty: Difficulty;
  points: Points;
  question: string;
  /** Omitted unless the player has already submitted an attempt for this song. */
  officialAnswer?: string;
}

export interface UpcomingSong {
  rank: number;
  artist: string;
  title: string;
  year: number;
  dateCet: string;
  timeSlotCet: string;
  estimatedStartUtc: number;
  difficulty: Difficulty;
  points: Points;
}

export interface PlayerAttempt {
  submittedText: string;
  isCorrect: boolean;
  pointsAwarded: number;
  speedBonus: boolean;
  doublePoints: boolean;
  matchMethod: MatchMethod;
  submittedAt: number;
}

export type LiveFeedStatus = "matched" | "unmatched" | "empty" | "error";

export interface LiveMeta {
  fetchedAt: number;
  rawArtist: string | null;
  rawTitle: string | null;
  status: LiveFeedStatus;
  imageUrl?: string | null;
}

export interface CurrentSongResponse {
  status: BroadcastStatus;
  source: CurrentSource;
  serverTimeUtc: number;
  broadcastStartUtc: number | null;
  broadcastEndUtc: number | null;
  isDoublePointsDay: boolean;
  song: PublicSong | null;
  upcomingSong: UpcomingSong | null;
  nextEventUtc: number | null;
  attempt: PlayerAttempt | null;
  questionShownAt: number | null;
  liveMeta?: LiveMeta;
}

export interface PlayerResponse {
  id: string;
  displayName: string;
  createdAt: number;
}

export interface PlayerTotals {
  totalPoints: number;
  correctCount: number;
  answeredCount: number;
  easyCount: number;
  mediumCount: number;
  hardCount: number;
  lastCorrectAt: number | null;
}

export interface SubmitAnswerResponse {
  isCorrect: boolean;
  pointsAwarded: number;
  speedBonus: boolean;
  doublePoints: boolean;
  officialAnswer: string;
  matchMethod: MatchMethod;
  submittedAt: number;
  playerTotals: PlayerTotals;
}

export interface LeaderboardEntry {
  rank: number;
  playerId: string;
  displayName: string;
  totalPoints: number;
  correctCount: number;
  answeredCount: number;
  easyCount: number;
  mediumCount: number;
  hardCount: number;
  lastCorrectAt: number | null;
}

export interface LeaderboardResponse {
  isDemo: boolean;
  players: LeaderboardEntry[];
}

export interface WrapupPodiumEntry {
  rank: 1 | 2 | 3;
  playerId: string;
  displayName: string;
  firstName: string;
  nameHistory: string[];
  totalPoints: number;
  correctCount: number;
  answeredCount: number;
  easyCount: number;
  mediumCount: number;
  hardCount: number;
}

export interface WrapupTypoExample {
  submittedText: string;
  officialAnswer: string;
  songRank: number;
}

export type WrapupAwardId =
  | "fastest_draw"
  | "sharp_shooter"
  | "true_grit"
  | "storm_trooper";

export interface WrapupAwardWinner {
  playerId: string;
  displayName: string;
  firstName: string;
  statValue: number;
  answeredCount: number;
  correctCount: number;
  examples?: WrapupTypoExample[];
}

export interface WrapupAward {
  id: WrapupAwardId;
  winners: WrapupAwardWinner[];
  minAnswersThreshold?: number;
}

export interface WrapupSummaryStats {
  totalPlayers: number;
  totalAnswers: number;
  totalCorrect: number;
  totalSpeedBonuses: number;
}

export interface WrapupProgressionPoint {
  songRank: number;
  submittedAt: number;
  pointsAwarded: number;
  cumulativePoints: number;
  speedBonus: boolean;
  doublePoints: boolean;
  dateCet: string;
  difficulty: Difficulty;
}

export interface WrapupDifficultyPointsSlice {
  totalPoints: number;
  regularPoints: number;
  speedBonusPoints: number;
}

export type WrapupDifficultyPointsBreakdown = Record<
  Difficulty,
  WrapupDifficultyPointsSlice
>;

export interface WrapupBestDay {
  dateCet: string;
  points: number;
}

export interface WrapupPersonalProgression {
  playerId: string;
  displayName: string;
  rank: number;
  totalPlayers: number;
  totalPoints: number;
  correctCount: number;
  answeredCount: number;
  speedBonusCount: number;
  bestDay: WrapupBestDay | null;
  difficultyBreakdown: WrapupDifficultyPointsBreakdown;
  points: WrapupProgressionPoint[];
}

export interface WrapupResponse {
  available: true;
  isPreview: boolean;
  isMock: boolean;
  generatedAtUtc: number;
  broadcastStartUtc: number | null;
  broadcastEndUtc: number | null;
  summary: WrapupSummaryStats;
  podium: WrapupPodiumEntry[];
  awards: {
    fastestDraw: WrapupAward;
    sharpShooter: WrapupAward;
    trueGrit: WrapupAward;
    stormTrooper: WrapupAward;
  };
  personalProgression: WrapupPersonalProgression | null;
}
