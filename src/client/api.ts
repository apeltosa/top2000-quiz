import type { CurrentSongResponse } from "../shared/types.ts";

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

  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const payload = (await response.json()) as { error?: string };
      if (payload.error) {
        message = payload.error;
      }
    } catch {
      // Keep default status message when error body is not JSON
    }
    throw new Error(message);
  }

  return (await response.json()) as CurrentSongResponse;
}
