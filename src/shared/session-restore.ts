import { MAX_PLAYER_ID_LENGTH } from "./constants.ts";

export function extractRestorePlayerId(search: string): string | null {
  try {
    const raw = new URLSearchParams(search).get("restore");
    if (!raw) {
      return null;
    }
    const trimmed = raw.trim();
    if (trimmed.length === 0 || trimmed.length > MAX_PLAYER_ID_LENGTH) {
      return null;
    }
    return trimmed;
  } catch {
    return null;
  }
}

export function buildUrlWithoutRestore(location: {
  pathname: string;
  search: string;
  hash: string;
}): string {
  const params = new URLSearchParams(location.search);
  params.delete("restore");
  const query = params.toString();
  return `${location.pathname}${query ? `?${query}` : ""}${location.hash}`;
}
