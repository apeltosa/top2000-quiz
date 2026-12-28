import { useCallback, useEffect, useRef, useState } from "react";
import type { LeaderboardEntry } from "../../shared/types.ts";
import { fetchLeaderboard } from "../api.ts";
import { useI18n } from "../i18n/context.tsx";
import { formatPointsShort, translateApiError } from "../i18n/translations.ts";
import {
  CornerFlourishes,
  LaurelCrown,
  LaurelMedal,
  OrnamentalDivider,
} from "./ArtNouveauFrames.tsx";

const LEADERBOARD_POLL_MS = 30_000;

export interface LeaderboardViewProps {
  isActive: boolean;
  currentPlayerId: string | null;
  currentPlayerName?: string | null;
  isDemo?: boolean;
  isDoublePointsDay?: boolean;
}

function podiumSlotOrder(players: LeaderboardEntry[]): LeaderboardEntry[] {
  const top3 = players.slice(0, 3);
  if (top3.length === 3) {
    // Visual podium order: 2nd | 1st | 3rd
    return [top3[1]!, top3[0]!, top3[2]!];
  }
  return top3;
}

export function LeaderboardView({
  isActive,
  currentPlayerId,
  currentPlayerName,
  isDemo = false,
  isDoublePointsDay = false,
}: LeaderboardViewProps) {
  const { locale, t } = useI18n();
  const [players, setPlayers] = useState<LeaderboardEntry[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdatedSec, setLastUpdatedSec] = useState<number | null>(null);
  const reqSeqRef = useRef(0);
  const prevIsDemoRef = useRef(isDemo);

  useEffect(() => {
    if (prevIsDemoRef.current !== isDemo) {
      prevIsDemoRef.current = isDemo;
      reqSeqRef.current += 1;
      setPlayers(null);
      setError(null);
      setLastUpdatedSec(null);
    }
  }, [isDemo]);

  const loadLeaderboard = useCallback(
    async (signal?: AbortSignal) => {
      const seq = ++reqSeqRef.current;
      setLoading(true);
      try {
        const response = await fetchLeaderboard({
          isDemo,
          signal,
        });
        if (seq !== reqSeqRef.current) {
          return;
        }
        setPlayers(response.players);
        setError(null);
        setLastUpdatedSec(Math.floor(Date.now() / 1000));
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        if (seq !== reqSeqRef.current) {
          return;
        }
        setError(translateApiError(t, err, t.leaderboard.loadError));
      } finally {
        if (seq === reqSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [isDemo, t],
  );

  useEffect(() => {
    if (!isActive) {
      return;
    }

    const controller = new AbortController();
    if (!document.hidden) {
      void loadLeaderboard(controller.signal);
    }

    const pollId = window.setInterval(() => {
      if (document.hidden) {
        return;
      }
      void loadLeaderboard();
    }, LEADERBOARD_POLL_MS);

    const handleVisibilityChange = () => {
      if (!document.hidden) {
        void loadLeaderboard();
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      controller.abort();
      window.clearInterval(pollId);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [isActive, currentPlayerName, loadLeaderboard]);

  const updatedLabel =
    lastUpdatedSec !== null
      ? new Date(lastUpdatedSec * 1000).toLocaleTimeString(locale, {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        })
      : null;

  const podiumPlayers = players ? podiumSlotOrder(players) : [];

  return (
    <section
      className={`card leaderboard-card${isDoublePointsDay ? " leaderboard-card-final-day" : ""}`}
      aria-label={t.leaderboard.sectionLabel}
    >
      <CornerFlourishes variant="gold" />
      <div className="leaderboard-header">
        <div>
          <p className="leaderboard-kicker">
            {isDemo ? t.leaderboard.demoKicker : t.leaderboard.liveKicker}
          </p>
          <h2 className="leaderboard-title">
            {isDemo ? t.leaderboard.demoTitle : t.leaderboard.liveTitle}
          </h2>
          {isDoublePointsDay && (
            <span className="leaderboard-final-day-badge" role="status">
              <span aria-hidden="true">✦</span> {t.finalDay.leaderboardBadge}
            </span>
          )}
        </div>
        <div className="leaderboard-header-actions">
          <button
            type="button"
            className="btn-refresh"
            onClick={() => {
              void loadLeaderboard();
            }}
            disabled={loading}
            aria-label={t.leaderboard.refreshAria}
          >
            {loading && players !== null
              ? t.leaderboard.refreshing
              : t.leaderboard.refresh}
          </button>
        </div>
      </div>

      {isDemo && (
        <div className="preview-leaderboard-banner" role="status">
          <span className="preview-pill">{t.leaderboard.demoPill}</span>
          <span>{t.leaderboard.demoBanner}</span>
        </div>
      )}

      <p className="leaderboard-meta">
        {t.leaderboard.metaPrefix}
        {updatedLabel ? t.leaderboard.updatedAt(updatedLabel) : ""}
      </p>

      <OrnamentalDivider variant="gold" className="leaderboard-divider" />

      {error && (
        <div className="status-banner status-error leaderboard-error" role="alert">
          {error}
        </div>
      )}

      {players === null && !error && (
        <div className="leaderboard-state" aria-busy="true">
          <p className="state-copy">{t.leaderboard.loading}</p>
        </div>
      )}

      {players !== null && players.length === 0 && !error && (
        <div className="leaderboard-state">
          <p className="state-heading">{t.leaderboard.emptyHeading}</p>
          <p className="state-copy">
            {isDemo ? t.leaderboard.emptyDemo : t.leaderboard.emptyLive}
          </p>
        </div>
      )}

      {players !== null && players.length > 0 && (
        <>
          <div
            className={`podium-grid${podiumPlayers.length < 3 ? " podium-grid-compact" : ""}`}
            aria-label={t.leaderboard.podiumAria}
          >
            {podiumPlayers.map((entry) => {
              const isCurrent =
                currentPlayerId !== null && entry.playerId === currentPlayerId;
              const placeClass =
                entry.rank === 1
                  ? "podium-first"
                  : entry.rank === 2
                    ? "podium-second"
                    : "podium-third";

              return (
                <div
                  key={entry.playerId}
                  className={`podium-card ${placeClass}${isCurrent ? " podium-card-current" : ""}`}
                >
                  <div className="podium-badge">
                    {entry.rank === 1 ? (
                      <LaurelCrown />
                    ) : (
                      <LaurelMedal rank={entry.rank === 2 ? 2 : 3} />
                    )}
                    <span className="podium-rank-label">#{entry.rank}</span>
                  </div>
                  <p className="podium-name" title={entry.displayName}>
                    {entry.displayName}
                  </p>
                  {isCurrent && (
                    <span className="you-badge you-badge-podium">
                      {t.leaderboard.youBadge}
                    </span>
                  )}
                  <p className="podium-points">
                    {formatPointsShort(t, entry.totalPoints)}
                  </p>
                  <p className="podium-correct">
                    {t.leaderboard.correctOfTotal(
                      entry.correctCount,
                      entry.answeredCount,
                    )}
                  </p>
                </div>
              );
            })}
          </div>

          <ol className="leaderboard-list" aria-label={t.leaderboard.listAria}>
            {players.map((entry) => {
              const isCurrent =
                currentPlayerId !== null && entry.playerId === currentPlayerId;
              const rankTone =
                entry.rank === 1
                  ? " rank-num-gold"
                  : entry.rank === 2
                    ? " rank-num-silver"
                    : entry.rank === 3
                      ? " rank-num-bronze"
                      : "";

              return (
                <li
                  key={entry.playerId}
                  className={`leaderboard-row${isCurrent ? " leaderboard-row-current" : ""}`}
                  aria-current={isCurrent ? "true" : undefined}
                >
                  <span className={`leaderboard-rank${rankTone}`}>
                    #{entry.rank}
                  </span>

                  <div className="leaderboard-player">
                    <div className="leaderboard-name-row">
                      <span className="leaderboard-name">
                        {entry.displayName}
                      </span>
                      {isCurrent && (
                        <span className="you-badge">{t.leaderboard.youBadge}</span>
                      )}
                    </div>
                    <div
                      className="leaderboard-breakdown"
                      aria-label={t.leaderboard.breakdownAria}
                    >
                      <span className="leaderboard-correct-total">
                        {t.leaderboard.correctOfTotal(
                          entry.correctCount,
                          entry.answeredCount,
                        )}
                      </span>
                      <span className="breakdown-sep" aria-hidden="true">·</span>
                      <span
                        className="breakdown-chip breakdown-easy"
                        title={t.leaderboard.breakdownTitle.Easy}
                      >
                        {t.common.difficultyShort.Easy} {entry.easyCount}
                      </span>
                      <span
                        className="breakdown-chip breakdown-medium"
                        title={t.leaderboard.breakdownTitle.Medium}
                      >
                        {t.common.difficultyShort.Medium} {entry.mediumCount}
                      </span>
                      <span
                        className="breakdown-chip breakdown-hard"
                        title={t.leaderboard.breakdownTitle.Hard}
                      >
                        {t.common.difficultyShort.Hard} {entry.hardCount}
                      </span>
                    </div>
                  </div>

                  <div className="leaderboard-score">
                    <span className="leaderboard-points">{entry.totalPoints}</span>
                    <span className="leaderboard-points-unit">
                      {entry.totalPoints === 1
                        ? t.common.ptSingular
                        : t.common.ptPlural}
                    </span>
                  </div>
                </li>
              );
            })}
          </ol>
        </>
      )}
    </section>
  );
}
