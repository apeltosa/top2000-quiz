import {
  DOUBLE_POINTS_DAY_MULTIPLIER,
  DOUBLE_POINTS_END_UTC,
  DOUBLE_POINTS_START_UTC,
  SPEED_BONUS_MULTIPLIER,
} from "./constants.ts";

export function isDoublePointsTime(utcSec: number): boolean {
  return utcSec >= DOUBLE_POINTS_START_UTC && utcSec < DOUBLE_POINTS_END_UTC;
}

export function getPointsMultiplier(options: {
  doublePoints: boolean;
  speedBonus: boolean;
}): number {
  let multiplier = 1;
  if (options.doublePoints) {
    multiplier *= DOUBLE_POINTS_DAY_MULTIPLIER;
  }
  if (options.speedBonus) {
    multiplier *= SPEED_BONUS_MULTIPLIER;
  }
  return multiplier;
}

export function calculatePointsAwarded(options: {
  basePoints: number;
  isCorrect: boolean;
  doublePoints: boolean;
  speedBonus: boolean;
}): number {
  if (!options.isCorrect) {
    return 0;
  }
  return (
    options.basePoints *
    getPointsMultiplier({
      doublePoints: options.doublePoints,
      speedBonus: options.speedBonus,
    })
  );
}

export function inferDoublePointsFromAttempt(options: {
  basePoints: number;
  isCorrect: boolean;
  pointsAwarded: number;
  speedBonus: boolean;
}): boolean {
  if (!options.isCorrect) {
    return false;
  }
  const threshold =
    options.basePoints *
    getPointsMultiplier({ doublePoints: true, speedBonus: options.speedBonus });
  return options.pointsAwarded >= threshold;
}
