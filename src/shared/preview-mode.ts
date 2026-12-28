import { MAX_RANK, MIN_RANK } from "./constants.ts";
import type { BroadcastStatus } from "./types.ts";

export interface PreviewLocationState {
  enabled: boolean;
  rank: number;
  finalDay: boolean;
}

export interface PreviewVisibilityState {
  status: BroadcastStatus;
  broadcastStartUtc: number | null;
  nowUtcSec: number;
}

const PREVIEW_QUERY_PARAMS = ["demo", "preview", "rank", "finalDay"] as const;

export function clampPreviewRank(rank: number): number {
  return Math.max(MIN_RANK, Math.min(MAX_RANK, Math.round(rank)));
}

export function isPreviewPath(pathname: string): boolean {
  return pathname.toLowerCase().replace(/\/+$/, "") === "/preview";
}

export function parsePreviewLocation(location: {
  pathname: string;
  search: string;
}): PreviewLocationState {
  try {
    const params = new URLSearchParams(location.search);
    const enabled =
      isPreviewPath(location.pathname) ||
      params.get("demo") === "1" ||
      params.get("preview") === "1";
    const finalDay = params.get("finalDay") === "1";
    const rawRank = params.get("rank");
    if (rawRank && /^\d+$/.test(rawRank.trim())) {
      const parsed = Number(rawRank.trim());
      if (Number.isSafeInteger(parsed)) {
        return { enabled, rank: clampPreviewRank(parsed), finalDay };
      }
    }
    return { enabled, rank: MAX_RANK, finalDay };
  } catch {
    return { enabled: false, rank: MAX_RANK, finalDay: false };
  }
}

export function buildUrlWithoutPreview(location: {
  pathname: string;
  search: string;
  hash: string;
}): string {
  const pathname = isPreviewPath(location.pathname) ? "/" : location.pathname;
  const params = new URLSearchParams(location.search);
  for (const key of PREVIEW_QUERY_PARAMS) {
    params.delete(key);
  }
  const query = params.toString();
  return `${pathname}${query ? `?${query}` : ""}${location.hash}`;
}

export function isPreviewUiButtonVisible(
  state: PreviewVisibilityState | null,
): boolean {
  if (state === null) {
    return false;
  }
  if (state.status !== "pre_broadcast") {
    return false;
  }
  if (
    state.broadcastStartUtc === null ||
    state.nowUtcSec >= state.broadcastStartUtc
  ) {
    return false;
  }
  return true;
}
