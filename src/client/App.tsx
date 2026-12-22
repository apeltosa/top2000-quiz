import { useCallback, useEffect, useRef, useState } from "react";
import type {
  CurrentSongResponse,
  Difficulty,
  PlayerResponse,
  SubmitAnswerResponse,
} from "../shared/types.ts";
import { ApiError, fetchCurrentSong, fetchPlayer } from "./api.ts";
import {
  CornerFlourishes,
  OrnamentalDivider,
} from "./components/ArtNouveauFrames.tsx";
import { BroadcastState } from "./components/BroadcastState.tsx";
import { CelebrationOverlay } from "./components/CelebrationOverlay.tsx";
import { Header } from "./components/Header.tsx";
import { LeaderboardView } from "./components/LeaderboardView.tsx";
import { OnboardingModal } from "./components/OnboardingModal.tsx";
import { SongCard } from "./components/SongCard.tsx";
import { type AppTab, TabNav } from "./components/TabNav.tsx";
import {
  clearStoredSession,
  loadStoredSession,
  saveStoredSession,
} from "./utils/session.ts";
import { getLocalTimeZoneName } from "./utils/time.ts";

const POLL_INTERVAL_MS = 15_000;

type SessionStatus = "loading" | "ready" | "onboarding";

function readQueryAt(): string | null {
  try {
    return new URLSearchParams(window.location.search).get("at");
  } catch {
    return null;
  }
}

export function App() {
  const [activeTab, setActiveTab] = useState<AppTab>("quiz");
  const [player, setPlayer] = useState<PlayerResponse | null>(null);
  const [sessionStatus, setSessionStatus] = useState<SessionStatus>("loading");
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [data, setData] = useState<CurrentSongResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [clockOffsetSec, setClockOffsetSec] = useState(0);
  const [nowUtcSec, setNowUtcSec] = useState(() =>
    Math.floor(Date.now() / 1000),
  );
  const [celebration, setCelebration] = useState<{
    id: string;
    points: number;
    difficulty?: Difficulty;
  } | null>(null);
  const atParamRef = useRef<string | null>(readQueryAt());
  const playerIdRef = useRef<string | null>(null);
  const currentSongRef = useRef(data?.song ?? null);
  const currentReqSeqRef = useRef(0);
  const refreshingEventRef = useRef<number | null>(null);

  useEffect(() => {
    currentSongRef.current = data?.song ?? null;
  }, [data?.song]);

  useEffect(() => {
    playerIdRef.current = player?.id ?? null;
  }, [player?.id]);

  useEffect(() => {
    const stored = loadStoredSession();
    if (!stored) {
      setSessionStatus("onboarding");
      return;
    }

    const controller = new AbortController();
    void (async () => {
      try {
        const verified = await fetchPlayer(stored.id, controller.signal);
        saveStoredSession({
          id: verified.id,
          displayName: verified.displayName,
        });
        setPlayer(verified);
        setSessionStatus("ready");
        setSessionError(null);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        if (err instanceof ApiError && err.status === 404) {
          clearStoredSession();
          setPlayer(null);
          setSessionStatus("onboarding");
          setSessionError(null);
          return;
        }
        // Preserve stored session on transient network/server errors
        setPlayer({
          id: stored.id,
          displayName: stored.displayName,
          createdAt: 0,
        });
        setSessionStatus("ready");
        setSessionError(
          err instanceof Error
            ? err.message
            : "Unable to verify player session",
        );
      }
    })();

    return () => {
      controller.abort();
    };
  }, []);

  const handlePlayerCreated = useCallback((created: PlayerResponse) => {
    saveStoredSession({ id: created.id, displayName: created.displayName });
    setPlayer(created);
    setSessionStatus("ready");
    setSessionError(null);
  }, []);

  const handlePlayerUpdated = useCallback((updated: PlayerResponse) => {
    saveStoredSession({ id: updated.id, displayName: updated.displayName });
    setPlayer(updated);
    setSessionError(null);
  }, []);

  const loadCurrent = useCallback(async (signal?: AbortSignal) => {
    const seq = ++currentReqSeqRef.current;
    try {
      const response = await fetchCurrentSong({
        at: atParamRef.current,
        playerId: playerIdRef.current,
        signal,
      });
      if (seq !== currentReqSeqRef.current) {
        return;
      }
      const localNowSec = Math.floor(Date.now() / 1000);
      setClockOffsetSec(response.serverTimeUtc - localNowSec);
      setNowUtcSec(response.serverTimeUtc);
      setData(response);
      setError(null);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      if (seq !== currentReqSeqRef.current) {
        return;
      }
      setError(err instanceof Error ? err.message : "Unable to sync quiz state");
    }
  }, []);

  useEffect(() => {
    if (!player?.id) {
      return;
    }
    playerIdRef.current = player.id;
    const controller = new AbortController();
    void loadCurrent(controller.signal);
    return () => {
      controller.abort();
    };
  }, [player?.id, loadCurrent]);

  const handleDismissCelebration = useCallback(() => {
    setCelebration(null);
  }, []);

  const handleAnswerSubmitted = useCallback(
    (
      songRank: number,
      submittedText: string,
      response: SubmitAnswerResponse,
    ) => {
      if (response.isCorrect) {
        const matchedSong =
          currentSongRef.current?.rank === songRank
            ? currentSongRef.current
            : null;
        setCelebration({
          id: crypto.randomUUID(),
          points: response.pointsAwarded,
          difficulty: matchedSong?.difficulty,
        });
      }

      setData((prev) => {
        if (!prev || !prev.song || prev.song.rank !== songRank) {
          return prev;
        }
        return {
          ...prev,
          song: {
            ...prev.song,
            officialAnswer: response.officialAnswer,
          },
          attempt: {
            submittedText,
            isCorrect: response.isCorrect,
            pointsAwarded: response.pointsAwarded,
            matchMethod: response.matchMethod,
            submittedAt: response.submittedAt,
          },
        };
      });
    },
    [],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadCurrent(controller.signal);

    const pollId = window.setInterval(() => {
      void loadCurrent();
    }, POLL_INTERVAL_MS);

    return () => {
      controller.abort();
      window.clearInterval(pollId);
    };
  }, [loadCurrent]);

  useEffect(() => {
    const tickId = window.setInterval(() => {
      const current = Math.floor(Date.now() / 1000) + clockOffsetSec;
      setNowUtcSec(current);
    }, 1000);

    return () => {
      window.clearInterval(tickId);
    };
  }, [clockOffsetSec]);

  useEffect(() => {
    if (!data || data.nextEventUtc === null || atParamRef.current !== null) {
      return;
    }

    if (
      nowUtcSec >= data.nextEventUtc &&
      refreshingEventRef.current !== data.nextEventUtc
    ) {
      refreshingEventRef.current = data.nextEventUtc;
      void loadCurrent();
    }
  }, [data, nowUtcSec, loadCurrent]);

  const localTz = getLocalTimeZoneName();
  const displayError = error ?? sessionError;

  return (
    <>
      <main
        className="app-shell"
        aria-hidden={sessionStatus === "onboarding" ? true : undefined}
      >
        <Header player={player} onPlayerUpdated={handlePlayerUpdated} />

        <TabNav
          activeTab={activeTab}
          onChange={setActiveTab}
          ariaHidden={sessionStatus === "onboarding"}
        />

        <div
          id="panel-quiz"
          role="tabpanel"
          aria-labelledby="tab-quiz"
          className="tab-panel"
          hidden={activeTab !== "quiz"}
        >
          {displayError && (
            <div className="status-banner status-error" role="alert">
              {displayError}
            </div>
          )}

          {!data && !displayError && (
            <section className="card state-card" aria-busy="true">
              <CornerFlourishes variant="gold" />
              <p className="state-copy">Tuning in to the Top 2000 schedule…</p>
            </section>
          )}

          {data && data.status === "playing" && data.song && (
            <SongCard
              song={data.song}
              upcomingSong={data.upcomingSong}
              nowUtcSec={nowUtcSec}
              source={data.source}
              playerId={player?.id ?? null}
              attempt={data.attempt}
              onAnswerSubmitted={handleAnswerSubmitted}
              onRefreshCurrent={() => {
                void loadCurrent();
              }}
            />
          )}

          {data && data.status !== "playing" && (
            <BroadcastState
              status={data.status}
              nowUtcSec={nowUtcSec}
              nextEventUtc={data.nextEventUtc}
              upcomingSong={data.upcomingSong}
            />
          )}
        </div>

        <div
          id="panel-leaderboard"
          role="tabpanel"
          aria-labelledby="tab-leaderboard"
          className="tab-panel"
          hidden={activeTab !== "leaderboard"}
        >
          <LeaderboardView
            isActive={activeTab === "leaderboard"}
            currentPlayerId={player?.id ?? null}
            currentPlayerName={player?.displayName ?? null}
          />
        </div>

        <footer className="app-footer">
          <OrnamentalDivider variant="muted" className="footer-divider" />
          <span>Synced with server schedule · Local time zone: {localTz}</span>
        </footer>
      </main>

      {celebration && (
        <CelebrationOverlay
          key={celebration.id}
          points={celebration.points}
          difficulty={celebration.difficulty}
          onDismiss={handleDismissCelebration}
        />
      )}

      {sessionStatus === "onboarding" && (
        <OnboardingModal onCreated={handlePlayerCreated} />
      )}
    </>
  );
}
