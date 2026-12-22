import { useCallback, useEffect, useRef, useState } from "react";
import type { LeaderboardEntry } from "../../shared/types.ts";
import { fetchLeaderboard } from "../api.ts";

const LEADERBOARD_POLL_MS = 15_000;

export interface LeaderboardViewProps {
  isActive: boolean;
  currentPlayerId: string | null;
  currentPlayerName?: string | null;
  isDemo?: boolean;
}

function CrownIcon() {
  return (
    <svg
      className="podium-icon"
      viewBox="0 0 24 24"
      width="22"
      height="22"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M3 18l-1-9 5.5 4L12 5l4.5 8L22 9l-1 9H3zm0 2h18v2H3v-2z" />
    </svg>
  );
}

function MedalIcon({ rank }: { rank: 2 | 3 }) {
  return (
    <svg
      className="podium-icon"
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M8 3h8l-2 5h-4L8 3z" />
      <circle cx="12" cy="14" r="6" />
      <text
        x="12"
        y="17.2"
        textAnchor="middle"
        fontSize="8.5"
        fontWeight="700"
        fill="currentColor"
        stroke="none"
      >
        {rank}
      </text>
    </svg>
  );
}

function formatPointsLabel(points: number): string {
  return `${points} ${points === 1 ? "pt" : "pts"}`;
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
}: LeaderboardViewProps) {
  const [players, setPlayers] = useState<LeaderboardEntry[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdatedSec, setLastUpdatedSec] = useState<number | null>(null);
  const reqSeqRef = useRef(0);

  const loadLeaderboard = useCallback(
    async (signal?: AbortSignal) => {
      const seq = ++reqSeqRef.current;
      setLoading(true);
      try {
        const response = await fetchLeaderboard({
          isDemo,
          playerId: currentPlayerId,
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
        setError(
          err instanceof Error ? err.message : "Unable to load leaderboard",
        );
      } finally {
        if (seq === reqSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [currentPlayerId, isDemo],
  );

  useEffect(() => {
    if (!isActive) {
      return;
    }

    const controller = new AbortController();
    void loadLeaderboard(controller.signal);

    const pollId = window.setInterval(() => {
      void loadLeaderboard();
    }, LEADERBOARD_POLL_MS);

    return () => {
      controller.abort();
      window.clearInterval(pollId);
    };
  }, [isActive, currentPlayerName, loadLeaderboard]);

  const updatedLabel =
    lastUpdatedSec !== null
      ? new Date(lastUpdatedSec * 1000).toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        })
      : null;

  const podiumPlayers = players ? podiumSlotOrder(players) : [];

  return (
    <section
      className="card leaderboard-card"
      aria-label="Leaderboard standings"
    >
      <div className="leaderboard-header">
        <div>
          <p className="leaderboard-kicker">
            {isDemo ? "Preview Standings — Demo Mode" : "Live Standings"}
          </p>
          <h2 className="leaderboard-title">
            {isDemo ? "Preview Standings" : "Leaderboard"}
          </h2>
        </div>
        <div className="leaderboard-header-actions">
          <button
            type="button"
            className="btn-refresh"
            onClick={() => {
              void loadLeaderboard();
            }}
            disabled={loading}
            aria-label="Refresh leaderboard"
          >
            {loading && players !== null ? "Refreshing…" : "Refresh"}
          </button>
        </div>
      </div>

      {isDemo && (
        <div className="preview-leaderboard-banner" role="status">
          <span className="preview-pill">Demo Mode</span>
          <span>
            Showing isolated Preview mode scores only — live broadcast standings
            are unaffected.
          </span>
        </div>
      )}

      <p className="leaderboard-meta">
        Ranked by points, then correct answers, then earliest last correct.
        {updatedLabel ? ` · Updated ${updatedLabel}` : ""}
      </p>

      {error && (
        <div className="status-banner status-error leaderboard-error" role="alert">
          {error}
        </div>
      )}

      {players === null && !error && (
        <div className="leaderboard-state" aria-busy="true">
          <p className="state-copy">Loading standings…</p>
        </div>
      )}

      {players !== null && players.length === 0 && !error && (
        <div className="leaderboard-state">
          <p className="state-heading">No players yet</p>
          <p className="state-copy">
            {isDemo
              ? "Try answering a song in Preview mode to appear on the demo standings!"
              : "Join the quiz and answer a question to take the top spot!"}
          </p>
        </div>
      )}

      {players !== null && players.length > 0 && (
        <>
          <div
            className={`podium-grid${podiumPlayers.length < 3 ? " podium-grid-compact" : ""}`}
            aria-label="Top 3 players"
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
                      <CrownIcon />
                    ) : (
                      <MedalIcon rank={entry.rank === 2 ? 2 : 3} />
                    )}
                    <span className="podium-rank-label">#{entry.rank}</span>
                  </div>
                  <p className="podium-name" title={entry.displayName}>
                    {entry.displayName}
                  </p>
                  {isCurrent && <span className="you-badge you-badge-podium">You</span>}
                  <p className="podium-points">{formatPointsLabel(entry.totalPoints)}</p>
                  <p className="podium-correct">
                    {entry.correctCount} correct
                  </p>
                </div>
              );
            })}
          </div>

          <ol className="leaderboard-list" aria-label="Full player rankings">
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
                      {isCurrent && <span className="you-badge">You</span>}
                    </div>
                    <div className="leaderboard-breakdown" aria-label="Correct answers breakdown">
                      <span className="leaderboard-correct-total">
                        {entry.correctCount} correct
                      </span>
                      <span className="breakdown-sep" aria-hidden="true">·</span>
                      <span className="breakdown-chip breakdown-easy" title="Easy correct">
                        E {entry.easyCount}
                      </span>
                      <span className="breakdown-chip breakdown-medium" title="Medium correct">
                        M {entry.mediumCount}
                      </span>
                      <span className="breakdown-chip breakdown-hard" title="Hard correct">
                        H {entry.hardCount}
                      </span>
                    </div>
                  </div>

                  <div className="leaderboard-score">
                    <span className="leaderboard-points">{entry.totalPoints}</span>
                    <span className="leaderboard-points-unit">
                      {entry.totalPoints === 1 ? "pt" : "pts"}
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
