import { LESS_BORING_BANNER_START_RANK, MIN_RANK } from "./constants.ts";
import type { BroadcastStatus } from "./types.ts";

export interface LessBoringBannerState {
  status: BroadcastStatus;
  songRank: number | null;
  upcomingSongRank: number | null;
  isFinalDayUi: boolean;
}

export function isLessBoringBannerVisible(
  state: LessBoringBannerState | null,
): boolean {
  if (state === null || state.isFinalDayUi) {
    return false;
  }

  if (state.status === "playing") {
    return (
      state.songRank !== null &&
      state.songRank >= MIN_RANK &&
      state.songRank <= LESS_BORING_BANNER_START_RANK
    );
  }

  if (state.status === "intermission") {
    return (
      state.upcomingSongRank === null ||
      (state.upcomingSongRank >= MIN_RANK &&
        state.upcomingSongRank < LESS_BORING_BANNER_START_RANK)
    );
  }

  return false;
}
