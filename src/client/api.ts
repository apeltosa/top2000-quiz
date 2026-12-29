import type {
  CurrentSongResponse,
  Language,
  LeaderboardResponse,
  PlayerResponse,
  SubmitAnswerResponse,
  WrapupResponse,
} from "../shared/types.ts";

export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

async function readJsonOrThrow<T>(response: Response): Promise<T> {
  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    let code: string | undefined;
    try {
      const payload = (await response.json()) as {
        error?: string;
        code?: string;
      };
      if (typeof payload.error === "string" && payload.error.length > 0) {
        message = payload.error;
      }
      if (typeof payload.code === "string" && payload.code.length > 0) {
        code = payload.code;
      }
    } catch {
      // Keep default status message when error body is not JSON
    }
    throw new ApiError(message, response.status, code);
  }

  return (await response.json()) as T;
}

export interface FetchCurrentOptions {
  at?: string | null;
  playerId?: string | null;
  isDemo?: boolean;
  rank?: number | null;
  lang?: Language;
  signal?: AbortSignal;
}

export async function fetchCurrentSong(
  options: FetchCurrentOptions = {},
): Promise<CurrentSongResponse> {
  const params = new URLSearchParams();
  if (options.isDemo) {
    params.set("demo", "1");
    if (typeof options.rank === "number" && Number.isInteger(options.rank)) {
      params.set("rank", String(options.rank));
    }
  } else if (options.at) {
    params.set("at", options.at);
  }
  if (options.playerId) {
    params.set("playerId", options.playerId);
  }
  if (options.lang) {
    params.set("lang", options.lang);
  }

  const query = params.toString();
  const url = query ? `/api/current?${query}` : "/api/current";

  const response = await fetch(url, {
    headers: { Accept: "application/json" },
    signal: options.signal,
  });

  return readJsonOrThrow<CurrentSongResponse>(response);
}

export interface SubmitAnswerOptions {
  playerId: string;
  songRank: number;
  answer: string;
  isDemo?: boolean;
  doublePointsPreview?: boolean;
  lang?: Language;
  signal?: AbortSignal;
}

export async function submitAnswer(
  options: SubmitAnswerOptions,
): Promise<SubmitAnswerResponse> {
  const response = await fetch("/api/answers", {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      playerId: options.playerId,
      songRank: options.songRank,
      answer: options.answer,
      isDemo: options.isDemo ?? false,
      ...(options.isDemo && options.doublePointsPreview
        ? { doublePointsPreview: true }
        : {}),
      ...(options.lang ? { lang: options.lang } : {}),
    }),
    signal: options.signal,
  });

  return readJsonOrThrow<SubmitAnswerResponse>(response);
}

export async function createPlayer(
  displayName: string,
  signal?: AbortSignal,
): Promise<PlayerResponse> {
  const response = await fetch("/api/players", {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ displayName }),
    signal,
  });

  return readJsonOrThrow<PlayerResponse>(response);
}

export async function fetchPlayer(
  id: string,
  signal?: AbortSignal,
): Promise<PlayerResponse> {
  const response = await fetch(`/api/players/${encodeURIComponent(id)}`, {
    headers: { Accept: "application/json" },
    signal,
  });

  return readJsonOrThrow<PlayerResponse>(response);
}

export async function updatePlayerDisplayName(
  id: string,
  displayName: string,
  signal?: AbortSignal,
): Promise<PlayerResponse> {
  const response = await fetch(`/api/players/${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ displayName }),
    signal,
  });

  return readJsonOrThrow<PlayerResponse>(response);
}

export interface FetchLeaderboardOptions {
  isDemo?: boolean;
  signal?: AbortSignal;
}

export async function fetchLeaderboard(
  options: FetchLeaderboardOptions = {},
): Promise<LeaderboardResponse> {
  const params = new URLSearchParams();
  params.set("demo", options.isDemo ? "1" : "0");

  const response = await fetch(`/api/leaderboard?${params.toString()}`, {
    headers: { Accept: "application/json" },
    signal: options.signal,
  });

  return readJsonOrThrow<LeaderboardResponse>(response);
}

export interface FetchWrapupOptions {
  lang?: Language;
  playerId?: string | null;
  previewToken?: string | null;
  isDemo?: boolean;
  isMock?: boolean;
  signal?: AbortSignal;
}

export async function fetchWrapup(
  options: FetchWrapupOptions = {},
): Promise<WrapupResponse> {
  const params = new URLSearchParams();
  if (options.lang) {
    params.set("lang", options.lang);
  }
  const cleanPlayerId = options.playerId?.trim() ?? "";
  if (cleanPlayerId.length > 0) {
    params.set("playerId", cleanPlayerId);
  }
  const cleanToken = options.previewToken?.trim() ?? "";
  if (cleanToken.length > 0) {
    if (options.isMock) {
      params.set("mock", "1");
    } else if (options.isDemo) {
      params.set("demo", "1");
    }
  }

  const query = params.toString();
  const url = query ? `/api/wrapup?${query}` : "/api/wrapup";

  const headers: Record<string, string> = {
    Accept: "application/json",
  };
  if (cleanToken.length > 0) {
    headers["X-Wrapup-Preview-Token"] = cleanToken;
  }

  const response = await fetch(url, {
    headers,
    signal: options.signal,
  });

  return readJsonOrThrow<WrapupResponse>(response);
}
