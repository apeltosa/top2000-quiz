import {
  DOUBLE_POINTS_DAY_MULTIPLIER,
  DOUBLE_POINTS_END_UTC,
} from "../../shared/constants.ts";
import { useI18n } from "../i18n/context.tsx";
import { formatDifficulty, formatPointsShort } from "../i18n/translations.ts";
import { formatCountdown } from "../utils/time.ts";
import { CornerFlourishes } from "./ArtNouveauFrames.tsx";

export interface FinalDayBannerProps {
  nowUtcSec: number;
  isPreviewOverride: boolean;
}

export function FinalDayBanner({
  nowUtcSec,
  isPreviewOverride,
}: FinalDayBannerProps) {
  const { t } = useI18n();
  const remainingSec = Math.max(0, DOUBLE_POINTS_END_UTC - nowUtcSec);

  return (
    <section
      className="final-day-banner"
      aria-label={t.finalDay.bannerAriaLabel}
    >
      <CornerFlourishes variant="gold" />
      <p className="final-day-banner-kicker">{t.finalDay.bannerKicker}</p>
      <h2 className="final-day-banner-title">
        <span className="final-day-star" aria-hidden="true">
          ✦
        </span>
        <span>{t.finalDay.bannerTitle}</span>
        <span className="final-day-star" aria-hidden="true">
          ✦
        </span>
      </h2>
      <p className="final-day-banner-copy">{t.finalDay.bannerCopy}</p>

      <div className="final-day-chips">
        <span className="final-day-chip final-day-chip-easy">
          {formatDifficulty(t, "Easy")}{" "}
          {formatPointsShort(t, 1 * DOUBLE_POINTS_DAY_MULTIPLIER)}
        </span>
        <span className="final-day-chip final-day-chip-medium">
          {formatDifficulty(t, "Medium")}{" "}
          {formatPointsShort(t, 2 * DOUBLE_POINTS_DAY_MULTIPLIER)}
        </span>
        <span className="final-day-chip final-day-chip-hard">
          {formatDifficulty(t, "Hard")}{" "}
          {formatPointsShort(t, 3 * DOUBLE_POINTS_DAY_MULTIPLIER)}
        </span>
        <span className="final-day-chip final-day-chip-speed">
          {t.finalDay.chipSpeed}
        </span>
      </div>

      <p className="final-day-countdown-pill" role="status">
        {isPreviewOverride
          ? t.finalDay.previewWindowNote
          : t.finalDay.countdownLabel(formatCountdown(remainingSec))}
      </p>
    </section>
  );
}
