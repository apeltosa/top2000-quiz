import { DOUBLE_POINTS_DAY_MULTIPLIER } from "../../shared/constants.ts";
import type { BroadcastStatus, UpcomingSong } from "../../shared/types.ts";
import { useI18n } from "../i18n/context.tsx";
import { formatDifficulty, formatPointsShort } from "../i18n/translations.ts";
import { formatCountdown, formatSlotWindow } from "../utils/time.ts";
import {
  CornerFlourishes,
  OrnamentalDivider,
  RadioSalonIcon,
} from "./ArtNouveauFrames.tsx";

interface BroadcastStateProps {
  status: Exclude<BroadcastStatus, "playing">;
  nowUtcSec: number;
  nextEventUtc: number | null;
  upcomingSong: UpcomingSong | null;
  isDoublePointsDay?: boolean;
  onEnterPreview?: () => void;
  onOpenWrapup?: () => void;
}

export function BroadcastState({
  status,
  nowUtcSec,
  nextEventUtc,
  upcomingSong,
  isDoublePointsDay = false,
  onEnterPreview,
  onOpenWrapup,
}: BroadcastStateProps) {
  const { locale, t } = useI18n();
  const remainingSec = nextEventUtc !== null ? nextEventUtc - nowUtcSec : null;

  if (status === "pre_broadcast") {
    const startWindow =
      nextEventUtc !== null
        ? formatSlotWindow(
            nextEventUtc,
            nextEventUtc + 3600,
            "Europe/Amsterdam",
            locale,
            t.common.localFallback,
          )
        : null;
    const localStartWindow =
      nextEventUtc !== null
        ? formatSlotWindow(
            nextEventUtc,
            nextEventUtc + 3600,
            undefined,
            locale,
            t.common.localFallback,
          )
        : null;

    return (
      <section className="card state-card" aria-label={t.broadcast.preSectionLabel}>
        <CornerFlourishes variant="gold" />
        <RadioSalonIcon status="pre_broadcast" />
        <h2 className="state-heading">{t.broadcast.preHeading}</h2>
        <OrnamentalDivider variant="gold" className="state-divider" />
        <p className="state-copy">{t.broadcast.preCopy}</p>

        {remainingSec !== null && (
          <div className="countdown" aria-live="polite">
            {formatCountdown(remainingSec)}
          </div>
        )}

        {startWindow && localStartWindow && (
          <div className="timezone-grid">
            <div className="timezone-box">
              <span className="timezone-label">
                {t.broadcast.startsLabel(startWindow.zoneName)}
              </span>
              <span className="timezone-value">{startWindow.label}</span>
            </div>
            <div className="timezone-box">
              <span className="timezone-label">
                {t.broadcast.yourTimeLabel(localStartWindow.zoneName)}
              </span>
              <span className="timezone-value">{localStartWindow.label}</span>
            </div>
          </div>
        )}

        {upcomingSong && (
          <div className="upcoming-teaser">
            <p className="upcoming-label">{t.broadcast.openingSong}</p>
            <p className="upcoming-title">
              #{upcomingSong.rank} — {upcomingSong.artist} · {upcomingSong.title}
            </p>
            <p className="upcoming-meta">
              {upcomingSong.year} · {formatDifficulty(t, upcomingSong.difficulty)} (
              {formatPointsShort(t, upcomingSong.points)})
            </p>
          </div>
        )}

        {onEnterPreview && (
          <div className="preview-cta-box">
            <p className="preview-cta-copy">{t.broadcast.previewCtaCopy}</p>
            <button
              type="button"
              className="preview-cta-btn"
              onClick={onEnterPreview}
            >
              {t.broadcast.previewCtaButton}
            </button>
          </div>
        )}
      </section>
    );
  }

  if (status === "intermission") {
    const upcomingPoints = upcomingSong
      ? isDoublePointsDay
        ? upcomingSong.points * DOUBLE_POINTS_DAY_MULTIPLIER
        : upcomingSong.points
      : 0;

    return (
      <section
        className={`card state-card${isDoublePointsDay ? " state-card-final-day" : ""}`}
        aria-label={t.broadcast.intermissionSectionLabel}
      >
        <CornerFlourishes variant="gold" />
        <RadioSalonIcon status="intermission" />
        <h2 className="state-heading">{t.broadcast.intermissionHeading}</h2>
        <OrnamentalDivider variant="gold" className="state-divider" />
        <p className="state-copy">{t.broadcast.intermissionCopy}</p>

        {remainingSec !== null && (
          <div className="countdown" aria-live="polite">
            {formatCountdown(remainingSec)}
          </div>
        )}

        {upcomingSong && (
          <div
            className={`upcoming-teaser${isDoublePointsDay ? " upcoming-teaser-final-day" : ""}`}
          >
            <p className="upcoming-label">{t.broadcast.upNext}</p>
            <p className="upcoming-title">
              #{upcomingSong.rank} — {upcomingSong.artist} · {upcomingSong.title}
            </p>
            <p className="upcoming-meta">
              {upcomingSong.year} · {formatDifficulty(t, upcomingSong.difficulty)} (
              {formatPointsShort(t, upcomingPoints)}
              {isDoublePointsDay ? ` · ${t.finalDay.multiplierTag}` : ""})
            </p>
          </div>
        )}
      </section>
    );
  }

  return (
    <section
      className="card state-card"
      aria-label={t.broadcast.postSectionLabel}
    >
      <CornerFlourishes variant="burgundy" />
      <RadioSalonIcon status="post_broadcast" />
      <h2 className="state-heading">{t.broadcast.postHeading}</h2>
      <OrnamentalDivider variant="gold" className="state-divider" />
      <p className="state-copy">{t.broadcast.postCopy}</p>
      {onOpenWrapup && (
        <div className="wrapup-cta-box">
          <button
            type="button"
            className="wrapup-cta-btn"
            onClick={onOpenWrapup}
          >
            {t.broadcast.watchWrapupButton}
          </button>
        </div>
      )}
    </section>
  );
}
