import type { CurrentSongResponse, PlayerResponse } from "../shared/types.ts";

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

async function readJsonOrThrow<T>(response: Response): Promise<T> {
  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const payload = (await response.json()) as { error?: string };
      if (typeof payload.error === "string" && payload.error.length > 0) {
        message = payload.error;
      }
    } catch {
      // Keep default status message when error body is not JSON
    }
    throw new ApiError(message, response.status);
  }

  return (await response.json()) as T;
}

export interface FetchCurrentOptions {
  at?: string | null;
  signal?: AbortSignal;
}

export async function fetchCurrentSong(
  options: FetchCurrentOptions = {},
): Promise<CurrentSongResponse> {
  const params = new URLSearchParams();
  if (options.at) {
    params.set("at", options.at);
  }

  const query = params.toString();
  const url = query ? `/api/current?${query}` : "/api/current";

  const response = await fetch(url, {
    headers: { Accept: "application/json" },
    signal: options.signal,
  });

  return readJsonOrThrow<CurrentSongResponse>(response);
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
