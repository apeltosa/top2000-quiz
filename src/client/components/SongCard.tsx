import {
  DOUBLE_POINTS_DAY_MULTIPLIER,
  SPEED_BONUS_WINDOW_SEC,
} from "../../shared/constants.ts";
import type {
  CurrentSource,
  PlayerAttempt,
  PublicSong,
  SubmitAnswerResponse,
  UpcomingSong,
} from "../../shared/types.ts";
import { useI18n } from "../i18n/context.tsx";
import { formatDifficulty, formatPointsShort } from "../i18n/translations.ts";
import { formatSlotWindow } from "../utils/time.ts";
import { AnswerPanel } from "./AnswerPanel.tsx";
import {
  CornerFlourishes,
  OrnamentalDivider,
  RankMedallion,
} from "./ArtNouveauFrames.tsx";
import { ProgressBar } from "./ProgressBar.tsx";

interface SongCardProps {
  song: PublicSong;
  upcomingSong: UpcomingSong | null;
  nowUtcSec: number;
  source?: CurrentSource;
  playerId: string | null;
  attempt: PlayerAttempt | null;
  questionShownAt: number | null;
  isDoublePointsDay?: boolean;
  onAnswerSubmitted: (
    songRank: number,
    submittedText: string,
    response: SubmitAnswerResponse,
  ) => void;
  onRefreshCurrent: () => void;
}

export function SongCard({
  song,
  upcomingSong,
  nowUtcSec,
  source = "schedule",
  playerId,
  attempt,
  questionShownAt,
  isDoublePointsDay = false,
  onAnswerSubmitted,
  onRefreshCurrent,
}: SongCardProps) {
  const { locale, t } = useI18n();
  const cetSlot = formatSlotWindow(
    song.slotStartUtc,
    song.slotEndUtc,
    "Europe/Amsterdam",
    locale,
    t.common.localFallback,
  );
  const localSlot = formatSlotWindow(
    song.slotStartUtc,
    song.slotEndUtc,
    undefined,
    locale,
    t.common.localFallback,
  );
  const elapsedSec = nowUtcSec - song.estimatedStartUtc;
  const difficultyClass = `difficulty-badge difficulty-${song.difficulty.toLowerCase()}`;
  const sourceClass = `source-badge source-${source}`;
  const sourceLabel = t.song.sourceLabels[source];
  const speedBonusRemainingSec =
    source !== "preview" && attempt === null && questionShownAt !== null
      ? Math.max(
          0,
          Math.min(
            SPEED_BONUS_WINDOW_SEC,
            questionShownAt + SPEED_BONUS_WINDOW_SEC - nowUtcSec,
          ),
        )
      : 0;
  const isSpeedBonusActive = speedBonusRemainingSec > 0;
  const effectiveBasePoints = isDoublePointsDay
    ? song.points * DOUBLE_POINTS_DAY_MULTIPLIER
    : song.points;
  const upcomingEffectivePoints = upcomingSong
    ? isDoublePointsDay
      ? upcomingSong.points * DOUBLE_POINTS_DAY_MULTIPLIER
      : upcomingSong.points
    : 0;

  return (
    <>
      <section
        className={`card song-card${isDoublePointsDay ? " song-card-final-day" : ""}`}
        aria-label={t.song.sectionLabel}
      >
        <CornerFlourishes variant="gold" />
        <div className="song-meta-row">
          <div className="song-meta-left">
            <RankMedallion
              rank={song.rank}
              ariaLabel={t.song.rankAria(song.rank)}
            />
            <span
              className={sourceClass}
              aria-label={t.song.sourceAria(sourceLabel)}
            >
              {source === "live" && (
                <span className="source-dot" aria-hidden="true" />
              )}
              {sourceLabel}
            </span>
          </div>
          <span className={difficultyClass}>
            {formatDifficulty(t, song.difficulty)} ·{" "}
            {formatPointsShort(t, effectiveBasePoints)}
            {isDoublePointsDay && (
              <span className="double-points-inline-tag">
                {t.finalDay.multiplierTag}
              </span>
            )}
          </span>
        </div>

        <h2 className="song-title">{song.title}</h2>
        <p className="song-artist">
          {song.artist} · <span className="song-year">{song.year}</span>
        </p>

        <div className="timezone-grid">
          <div className="timezone-box">
            <span className="timezone-label">
              {t.song.netherlandsLabel(cetSlot.zoneName)}
            </span>
            <span className="timezone-value">{cetSlot.label}</span>
          </div>
          <div className="timezone-box">
            <span className="timezone-label">
              {t.song.yourTimeLabel(localSlot.zoneName)}
            </span>
            <span className="timezone-value">{localSlot.label}</span>
          </div>
        </div>

        {source === "preview" ? (
          <div
            className="progress-wrap progress-preview"
            aria-label={t.song.previewProgressAria}
          >
            <div className="progress-track">
              <div className="progress-fill" style={{ width: "100%" }} />
              <span className="progress-filigree" aria-hidden="true" />
            </div>
            <div className="progress-labels">
              <span>{t.song.previewProgressText}</span>
            </div>
          </div>
        ) : (
          <ProgressBar elapsedSec={elapsedSec} durationSec={song.durationSec} />
        )}

        <OrnamentalDivider variant="gold" />

        <div className="question-box">
          <div className="question-header">
            <p className="question-label">{t.song.triviaQuestion}</p>
            {speedBonusRemainingSec > 0 && (
              <span
                className={`speed-bonus-badge${isDoublePointsDay ? " speed-bonus-badge-final-day" : ""}`}
                role="timer"
                aria-live="off"
                aria-label={t.song.speedBonusCountdownAria(
                  speedBonusRemainingSec,
                )}
              >
                {t.song.speedBonusCountdown(speedBonusRemainingSec)}
              </span>
            )}
          </div>
          <p className="question-text">{song.question}</p>
        </div>

        <AnswerPanel
          songRank={song.rank}
          points={song.points}
          playerId={playerId}
          attempt={attempt}
          officialAnswer={song.officialAnswer}
          isDemo={source === "preview"}
          isSpeedBonusActive={isSpeedBonusActive}
          isDoublePointsDay={isDoublePointsDay}
          onSubmitted={onAnswerSubmitted}
          onRefreshCurrent={onRefreshCurrent}
        />
      </section>

      {upcomingSong && (
        <aside
          className={`upcoming-teaser${isDoublePointsDay ? " upcoming-teaser-final-day" : ""}`}
          aria-label={t.song.upNextAria}
        >
          <p className="upcoming-label">{t.song.upNext}</p>
          <p className="upcoming-title">
            #{upcomingSong.rank} — {upcomingSong.artist} · {upcomingSong.title}
          </p>
          <p className="upcoming-meta">
            {upcomingSong.year} · {formatDifficulty(t, upcomingSong.difficulty)} (
            {formatPointsShort(t, upcomingEffectivePoints)}
            {isDoublePointsDay ? ` · ${t.finalDay.multiplierTag}` : ""})
          </p>
        </aside>
      )}
    </>
  );
}
