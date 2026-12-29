import { useCallback, useEffect, useRef, useState } from "react";
import { ANSWER_GRACE_PERIOD_SEC } from "../shared/constants.ts";
import { isDoublePointsTime } from "../shared/double-points.ts";
import { isLessBoringBannerVisible } from "../shared/less-boring-banner.ts";
import {
  buildUrlWithoutPreview,
  clampPreviewRank,
  isPreviewUiButtonVisible,
  parsePreviewLocation,
} from "../shared/preview-mode.ts";
import type {
  CurrentSongResponse,
  Difficulty,
  PlayerResponse,
  SubmitAnswerResponse,
  WrapupResponse,
} from "../shared/types.ts";
import { ApiError, fetchCurrentSong, fetchPlayer, fetchWrapup } from "./api.ts";
import { useI18n } from "./i18n/context.tsx";
import { translateApiError } from "./i18n/translations.ts";
import {
  CornerFlourishes,
  OrnamentalDivider,
} from "./components/ArtNouveauFrames.tsx";
import { BroadcastState } from "./components/BroadcastState.tsx";
import { CelebrationOverlay } from "./components/CelebrationOverlay.tsx";
import { FinalDayBanner } from "./components/FinalDayBanner.tsx";
import { Header } from "./components/Header.tsx";
import { LeaderboardView } from "./components/LeaderboardView.tsx";
import { OnboardingModal } from "./components/OnboardingModal.tsx";
import { PreviewBar } from "./components/PreviewBar.tsx";
import { SongCard } from "./components/SongCard.tsx";
import { type AppTab, TabNav } from "./components/TabNav.tsx";
import {
  type WrapupPreviewSource,
  WrapupSlideshow,
} from "./components/WrapupSlideshow.tsx";
import {
  buildUrlWithoutRestore,
  clearStoredSession,
  extractRestorePlayerId,
  loadStoredSession,
  saveStoredSession,
} from "./utils/session.ts";
import { getLocalTimeZoneName } from "./utils/time.ts";

const POLL_INTERVAL_MS = 15_000;
const WRAPUP_SEEN_STORAGE_KEY = "top2000_wrapup_seen_2026";

type SessionStatus = "loading" | "ready" | "onboarding";

function readQueryWrapupPreview(): string | null {
  try {
    const raw = new URLSearchParams(window.location.search).get("wrapupPreview");
    const trimmed = raw?.trim() ?? "";
    return trimmed.length > 0 ? trimmed : null;
  } catch {
    return null;
  }
}

function buildUrlWithoutParam(loc: Location, paramName: string): string {
  const params = new URLSearchParams(loc.search);
  params.delete(paramName);
  const query = params.toString();
  return `${loc.pathname}${query ? `?${query}` : ""}${loc.hash}`;
}

function hasSeenWrapup(): boolean {
  try {
    return window.localStorage.getItem(WRAPUP_SEEN_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function markWrapupSeen(): void {
  try {
    window.localStorage.setItem(WRAPUP_SEEN_STORAGE_KEY, "1");
  } catch {
    // Ignore storage errors in privacy mode
  }
}

function readQueryAt(): string | null {
  try {
    return new URLSearchParams(window.location.search).get("at");
  } catch {
    return null;
  }
}

function readQueryRestore(): string | null {
  try {
    return extractRestorePlayerId(window.location.search);
  } catch {
    return null;
  }
}

function readInitialPreview() {
  return parsePreviewLocation(window.location);
}

export function App() {
  const { lang, t } = useI18n();
  const [initialPreview] = useState(readInitialPreview);
  const [activeTab, setActiveTab] = useState<AppTab>("quiz");
  const [isPreviewMode, setIsPreviewMode] = useState(initialPreview.enabled);
  const [previewRank, setPreviewRank] = useState(initialPreview.rank);
  const [previewFinalDay, setPreviewFinalDay] = useState(
    () =>
      initialPreview.finalDay ||
      isDoublePointsTime(Math.floor(Date.now() / 1000)),
  );
  const [previewLoading, setPreviewLoading] = useState(false);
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
    speedBonus?: boolean;
    doublePoints?: boolean;
  } | null>(null);
  const [wrapupData, setWrapupData] = useState<WrapupResponse | null>(null);
  const [wrapupOpen, setWrapupOpen] = useState(false);
  const [wrapupPreviewSource, setWrapupPreviewSource] =
    useState<WrapupPreviewSource>("live");
  const [wrapupPreviewLoading, setWrapupPreviewLoading] = useState(false);
  const atParamRef = useRef<string | null>(readQueryAt());
  const restoreIdRef = useRef<string | null>(readQueryRestore());
  const wrapupPreviewTokenRef = useRef<string | null>(readQueryWrapupPreview());
  const wrapupAutoOpenedRef = useRef(false);
  const wrapupReqSeqRef = useRef(0);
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
    const restoreId = restoreIdRef.current;
    const stored = loadStoredSession();
    if (!restoreId && !stored) {
      setSessionStatus("onboarding");
      return;
    }

    if (restoreId) {
      try {
        window.history.replaceState(
          null,
          "",
          buildUrlWithoutRestore(window.location),
        );
      } catch {
        // Ignore history restrictions
      }
    }

    const controller = new AbortController();
    void (async () => {
      if (restoreId) {
        try {
          const verified = await fetchPlayer(restoreId, controller.signal);
          restoreIdRef.current = null;
          const persisted = saveStoredSession({
            id: verified.id,
            displayName: verified.displayName,
          });
          setPlayer(verified);
          setSessionStatus("ready");
          setSessionError(persisted ? null : t.app.storageBlockedWarning);
          return;
        } catch (err) {
          if (err instanceof DOMException && err.name === "AbortError") {
            return;
          }
          restoreIdRef.current = null;
          if (!stored) {
            setPlayer(null);
            setSessionStatus("onboarding");
            setSessionError(null);
            return;
          }
        }
      }

      if (!stored) {
        setSessionStatus("onboarding");
        return;
      }

      try {
        const verified = await fetchPlayer(stored.id, controller.signal);
        const persisted = saveStoredSession({
          id: verified.id,
          displayName: verified.displayName,
        });
        setPlayer(verified);
        setSessionStatus("ready");
        setSessionError(persisted ? null : t.app.storageBlockedWarning);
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
          translateApiError(t, err, t.app.verifySessionError),
        );
      }
    })();

    return () => {
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handlePlayerCreated = useCallback(
    (created: PlayerResponse) => {
      const persisted = saveStoredSession({
        id: created.id,
        displayName: created.displayName,
      });
      setPlayer(created);
      setSessionStatus("ready");
      setSessionError(persisted ? null : t.app.storageBlockedWarning);
    },
    [t],
  );

  const handlePlayerUpdated = useCallback(
    (updated: PlayerResponse) => {
      const persisted = saveStoredSession({
        id: updated.id,
        displayName: updated.displayName,
      });
      setPlayer(updated);
      setSessionError(persisted ? null : t.app.storageBlockedWarning);
    },
    [t],
  );

  const loadCurrent = useCallback(
    async (signal?: AbortSignal) => {
      const seq = ++currentReqSeqRef.current;
      if (isPreviewMode) {
        setPreviewLoading(true);
      }
      try {
        const response = await fetchCurrentSong({
          at: isPreviewMode ? null : atParamRef.current,
          playerId: playerIdRef.current,
          isDemo: isPreviewMode,
          rank: isPreviewMode ? previewRank : null,
          lang,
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
        setError(translateApiError(t, err, t.app.syncQuizError));
      } finally {
        if (seq === currentReqSeqRef.current) {
          setPreviewLoading(false);
        }
      }
    },
    [isPreviewMode, previewRank, lang, t],
  );

  const handleToggleFinalDayPreview = useCallback(() => {
    setPreviewFinalDay((prev) => !prev);
  }, []);

  const handleEnterPreview = useCallback(() => {
    currentReqSeqRef.current += 1;
    setCelebration(null);
    setData(null);
    setError(null);
    if (isDoublePointsTime(nowUtcSec)) {
      setPreviewFinalDay(true);
    }
    setIsPreviewMode(true);
  }, [nowUtcSec]);

  const handleExitPreview = useCallback(() => {
    currentReqSeqRef.current += 1;
    setCelebration(null);
    setData(null);
    setError(null);
    setPreviewLoading(false);
    setIsPreviewMode(false);
    try {
      window.history.replaceState(
        null,
        "",
        buildUrlWithoutPreview(window.location),
      );
    } catch {
      // Ignore history restrictions
    }
  }, []);

  const handleTogglePreview = useCallback(() => {
    if (isPreviewMode) {
      handleExitPreview();
    } else {
      handleEnterPreview();
    }
  }, [isPreviewMode, handleEnterPreview, handleExitPreview]);

  const handleJumpToRank = useCallback((nextRank: number) => {
    setPreviewRank(clampPreviewRank(nextRank));
  }, []);

  const handleDismissCelebration = useCallback(() => {
    setCelebration(null);
  }, []);

  const loadWrapupPreview = useCallback(
    async (source: WrapupPreviewSource, signal?: AbortSignal) => {
      const token = wrapupPreviewTokenRef.current;
      if (!token) {
        return;
      }
      const seq = ++wrapupReqSeqRef.current;
      setWrapupPreviewLoading(true);
      try {
        const result = await fetchWrapup({
          lang,
          playerId: player?.id ?? null,
          previewToken: token,
          isDemo: source === "demo",
          isMock: source === "mock",
          signal,
        });
        if (seq !== wrapupReqSeqRef.current) {
          return;
        }
        setWrapupData(result);
        if (!wrapupAutoOpenedRef.current) {
          wrapupAutoOpenedRef.current = true;
          setWrapupOpen(true);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        if (seq !== wrapupReqSeqRef.current) {
          return;
        }
        // Invalid/rejected token: silently clear and reveal nothing
        wrapupPreviewTokenRef.current = null;
        setWrapupData(null);
        setWrapupOpen(false);
      } finally {
        if (seq === wrapupReqSeqRef.current) {
          setWrapupPreviewLoading(false);
        }
      }
    },
    [lang, player?.id],
  );

  // Strip ?wrapupPreview= from URL immediately on mount
  useEffect(() => {
    if (!wrapupPreviewTokenRef.current) {
      return;
    }
    try {
      window.history.replaceState(
        null,
        "",
        buildUrlWithoutParam(window.location, "wrapupPreview"),
      );
    } catch {
      // Ignore history restrictions
    }
  }, []);

  // Fetch preview wrap-up once session restoration completes so playerId is included
  useEffect(() => {
    if (!wrapupPreviewTokenRef.current || sessionStatus === "loading") {
      return;
    }

    const controller = new AbortController();
    void loadWrapupPreview(wrapupPreviewSource, controller.signal);
    return () => {
      controller.abort();
    };
  }, [loadWrapupPreview, wrapupPreviewSource, sessionStatus]);

  const handleChangeWrapupPreviewSource = useCallback(
    (nextSource: WrapupPreviewSource) => {
      setWrapupPreviewSource(nextSource);
      setWrapupOpen(true);
    },
    [],
  );

  const handleCloseWrapup = useCallback(() => {
    if (wrapupData && !wrapupData.isPreview) {
      markWrapupSeen();
    }
    setWrapupOpen(false);
  }, [wrapupData]);

  const handleViewLeaderboardFromWrapup = useCallback(() => {
    if (wrapupData && !wrapupData.isPreview) {
      markWrapupSeen();
    }
    setWrapupOpen(false);
    setActiveTab("leaderboard");
  }, [wrapupData]);

  const handleOpenWrapup = useCallback(() => {
    if (wrapupData) {
      setWrapupOpen(true);
    }
  }, [wrapupData]);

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
          speedBonus: response.speedBonus,
          doublePoints: response.doublePoints,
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
            speedBonus: response.speedBonus,
            doublePoints: response.doublePoints,
            matchMethod: response.matchMethod,
            submittedAt: response.submittedAt,
          },
        };
      });
    },
    [],
  );

  useEffect(() => {
    if (sessionStatus === "loading" || activeTab !== "quiz") {
      return;
    }

    if (player?.id) {
      playerIdRef.current = player.id;
    }

    const controller = new AbortController();
    if (!document.hidden) {
      void loadCurrent(controller.signal);
    }

    if (isPreviewMode) {
      return () => {
        controller.abort();
      };
    }

    const pollId = window.setInterval(() => {
      if (document.hidden) {
        return;
      }
      void loadCurrent();
    }, POLL_INTERVAL_MS);

    const handleVisibilityChange = () => {
      if (!document.hidden) {
        void loadCurrent();
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      controller.abort();
      window.clearInterval(pollId);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [sessionStatus, activeTab, isPreviewMode, player?.id, loadCurrent]);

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
    if (
      activeTab !== "quiz" ||
      document.hidden ||
      isPreviewMode ||
      !data ||
      data.nextEventUtc === null ||
      atParamRef.current !== null
    ) {
      return;
    }

    const graceSec =
      data.source === "schedule" &&
      data.status === "playing" &&
      data.attempt === null
        ? ANSWER_GRACE_PERIOD_SEC
        : 0;
    const targetRefreshUtc = data.nextEventUtc + graceSec;

    if (
      nowUtcSec >= targetRefreshUtc &&
      refreshingEventRef.current !== targetRefreshUtc
    ) {
      refreshingEventRef.current = targetRefreshUtc;
      void loadCurrent();
    }
  }, [activeTab, isPreviewMode, data, nowUtcSec, loadCurrent]);

  const localTz = getLocalTimeZoneName(t.common.localFallback);
  const displayError = error ?? sessionError;
  const activeData =
    data &&
    (isPreviewMode ? data.source === "preview" : data.source !== "preview")
      ? data
      : null;
  const canEnterPreviewFromUi =
    !isPreviewMode &&
    isPreviewUiButtonVisible(
      activeData
        ? {
            status: activeData.status,
            broadcastStartUtc: activeData.broadcastStartUtc,
            nowUtcSec,
          }
        : null,
    );
  const isLiveDoublePointsDay =
    activeData !== null &&
    activeData.status !== "post_broadcast" &&
    activeData.status !== "pre_broadcast" &&
    isDoublePointsTime(nowUtcSec);
  const isFinalDayUi = isPreviewMode ? previewFinalDay : isLiveDoublePointsDay;
  const isFinalDayPreviewOverride =
    isPreviewMode && previewFinalDay && !isDoublePointsTime(nowUtcSec);
  const showLessBoringBanner = isLessBoringBannerVisible(
    activeData
      ? {
          status: activeData.status,
          songRank: activeData.song?.rank ?? null,
          upcomingSongRank: activeData.upcomingSong?.rank ?? null,
          isFinalDayUi,
        }
      : null,
  );

  useEffect(() => {
    document.body.classList.toggle("final-day-mode", isFinalDayUi);
    return () => {
      document.body.classList.remove("final-day-mode");
    };
  }, [isFinalDayUi]);

  // Automatically check /api/wrapup once the live broadcast enters post_broadcast
  useEffect(() => {
    if (
      isPreviewMode ||
      wrapupPreviewTokenRef.current !== null ||
      activeData?.status !== "post_broadcast"
    ) {
      return;
    }

    const seq = ++wrapupReqSeqRef.current;
    const controller = new AbortController();
    void (async () => {
      try {
        const result = await fetchWrapup({
          lang,
          playerId: player?.id ?? null,
          signal: controller.signal,
        });
        if (seq !== wrapupReqSeqRef.current) {
          return;
        }
        setWrapupData(result);
        if (!wrapupAutoOpenedRef.current && !hasSeenWrapup()) {
          wrapupAutoOpenedRef.current = true;
          setWrapupOpen(true);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        if (seq !== wrapupReqSeqRef.current) {
          return;
        }
        // 403 (e.g. ?at= spoofing before real broadcast end) silently reveals nothing
        if (err instanceof ApiError && err.status === 403) {
          setWrapupData(null);
        }
      }
    })();

    return () => {
      controller.abort();
    };
  }, [activeData?.status, isPreviewMode, lang, player?.id]);

  return (
    <>
      <main
        className="app-shell"
        aria-hidden={sessionStatus === "onboarding" ? true : undefined}
      >
        <Header
          player={player}
          onPlayerUpdated={handlePlayerUpdated}
          isPreviewMode={isPreviewMode}
          onTogglePreview={
            isPreviewMode || canEnterPreviewFromUi
              ? handleTogglePreview
              : undefined
          }
          isDoublePointsDay={isFinalDayUi}
          showLessBoringBanner={showLessBoringBanner}
        />

        {isFinalDayUi && (
          <FinalDayBanner
            nowUtcSec={nowUtcSec}
            isPreviewOverride={isFinalDayPreviewOverride}
          />
        )}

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
          {isPreviewMode && (
            <PreviewBar
              currentRank={previewRank}
              isLoading={previewLoading}
              onJumpToRank={handleJumpToRank}
              onExit={handleExitPreview}
              isFinalDayPreview={previewFinalDay}
              onToggleFinalDayPreview={handleToggleFinalDayPreview}
            />
          )}

          {displayError && (
            <div className="status-banner status-error" role="alert">
              {displayError}
            </div>
          )}

          {!activeData && !displayError && (
            <section className="card state-card" aria-busy="true">
              <CornerFlourishes variant="gold" />
              <p className="state-copy">
                {isPreviewMode
                  ? t.app.loadingPreview(previewRank)
                  : t.app.loadingSchedule}
              </p>
            </section>
          )}

          {activeData && activeData.status === "playing" && activeData.song && (
            <SongCard
              key={`${isPreviewMode ? "preview" : "live"}-${activeData.song.rank}`}
              song={activeData.song}
              upcomingSong={activeData.upcomingSong}
              nowUtcSec={nowUtcSec}
              source={activeData.source}
              playerId={player?.id ?? null}
              attempt={activeData.attempt}
              questionShownAt={activeData.questionShownAt}
              isDoublePointsDay={isFinalDayUi}
              onAnswerSubmitted={handleAnswerSubmitted}
              onRefreshCurrent={() => {
                void loadCurrent();
              }}
            />
          )}

          {activeData && activeData.status !== "playing" && (
            <BroadcastState
              status={activeData.status}
              nowUtcSec={nowUtcSec}
              nextEventUtc={activeData.nextEventUtc}
              upcomingSong={activeData.upcomingSong}
              isDoublePointsDay={isFinalDayUi}
              onEnterPreview={
                canEnterPreviewFromUi ? handleEnterPreview : undefined
              }
              onOpenWrapup={
                wrapupData && !wrapupData.isPreview ? handleOpenWrapup : undefined
              }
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
            isDemo={isPreviewMode}
            isDoublePointsDay={isFinalDayUi}
          />
        </div>

        <footer className="app-footer">
          <OrnamentalDivider variant="muted" className="footer-divider" />
          <span>{t.app.footer(localTz)}</span>
        </footer>
      </main>

      {celebration && (
        <CelebrationOverlay
          key={celebration.id}
          points={celebration.points}
          difficulty={celebration.difficulty}
          speedBonus={celebration.speedBonus}
          doublePoints={celebration.doublePoints}
          onDismiss={handleDismissCelebration}
        />
      )}

      {wrapupOpen && wrapupData && (
        <WrapupSlideshow
          data={wrapupData}
          currentPlayerId={player?.id ?? null}
          previewSource={wrapupPreviewSource}
          previewLoading={wrapupPreviewLoading}
          onChangePreviewSource={
            wrapupData.isPreview ? handleChangeWrapupPreviewSource : undefined
          }
          onClose={handleCloseWrapup}
          onViewLeaderboard={handleViewLeaderboardFromWrapup}
        />
      )}

      {sessionStatus === "onboarding" && (
        <OnboardingModal onCreated={handlePlayerCreated} />
      )}
    </>
  );
}
