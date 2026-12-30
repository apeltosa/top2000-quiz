import type {
  Difficulty,
  WrapupDifficultyPointsBreakdown,
} from "../../shared/types.ts";
import { useI18n } from "../i18n/context.tsx";
import { formatPointsShort } from "../i18n/translations.ts";

const DIFFICULTIES: readonly Difficulty[] = ["Easy", "Medium", "Hard"];

export interface DifficultyPointsStripProps {
  breakdown: WrapupDifficultyPointsBreakdown;
  totalPoints: number;
}

export function DifficultyPointsStrip({
  breakdown,
  totalPoints,
}: DifficultyPointsStripProps) {
  const { t } = useI18n();

  if (totalPoints <= 0) {
    return null;
  }

  const totalSpeedBonusPoints =
    breakdown.Easy.speedBonusPoints +
    breakdown.Medium.speedBonusPoints +
    breakdown.Hard.speedBonusPoints;

  const visibleDifficulties = DIFFICULTIES.filter(
    (diff) => breakdown[diff].totalPoints > 0,
  );

  const ariaLabel = t.wrapup.progression.difficultyStripAria(
    breakdown.Easy.totalPoints,
    breakdown.Easy.speedBonusPoints,
    breakdown.Medium.totalPoints,
    breakdown.Medium.speedBonusPoints,
    breakdown.Hard.totalPoints,
    breakdown.Hard.speedBonusPoints,
  );

  return (
    <div className="wrapup-difficulty-strip">
      <div className="wrapup-difficulty-bar" role="img" aria-label={ariaLabel}>
        {visibleDifficulties.map((diff) => {
          const slice = breakdown[diff];
          const segmentWidthPct = (slice.totalPoints / totalPoints) * 100;
          const regularWidthPct =
            (slice.regularPoints / slice.totalPoints) * 100;
          const speedWidthPct =
            (slice.speedBonusPoints / slice.totalPoints) * 100;

          return (
            <div
              key={diff}
              className={`wrapup-diff-segment wrapup-diff-${diff.toLowerCase()}`}
              style={{ width: `${segmentWidthPct}%` }}
            >
              {slice.regularPoints > 0 && (
                <span
                  className="wrapup-diff-regular"
                  style={{ width: `${regularWidthPct}%` }}
                />
              )}
              {slice.speedBonusPoints > 0 && (
                <span
                  className="wrapup-diff-speed"
                  style={{ width: `${speedWidthPct}%` }}
                />
              )}
            </div>
          );
        })}
      </div>

      <div className="wrapup-difficulty-legend">
        {DIFFICULTIES.map((diff) => {
          const slice = breakdown[diff];
          return (
            <span key={diff} className="wrapup-diff-legend-item">
              <span
                className={`wrapup-diff-swatch wrapup-diff-swatch-${diff.toLowerCase()}`}
                aria-hidden="true"
              />
              <span>{t.common.difficulty[diff]}</span>
              <strong className="wrapup-diff-legend-pts">
                {slice.totalPoints}
              </strong>
              {slice.speedBonusPoints > 0 && (
                <span className="wrapup-diff-legend-speed">
                  (+{slice.speedBonusPoints}⚡)
                </span>
              )}
            </span>
          );
        })}
      </div>

      {totalSpeedBonusPoints > 0 && (
        <div className="wrapup-diff-speed-key">
          <span className="wrapup-diff-speed-swatch" aria-hidden="true" />
          <span>
            {t.wrapup.progression.speedBonusStripKey(
              formatPointsShort(t, totalSpeedBonusPoints),
            )}
          </span>
        </div>
      )}
    </div>
  );
}
