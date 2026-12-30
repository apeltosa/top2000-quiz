import {
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import type {
  WrapupAward,
  WrapupPersonalProgression,
  WrapupPodiumEntry,
  WrapupResponse,
} from "../../shared/types.ts";
import { useI18n } from "../i18n/context.tsx";
import { formatPointsShort } from "../i18n/translations.ts";
import {
  CornerFlourishes,
  LaurelCrown,
  LaurelMedal,
  OrnamentalDivider,
  StainedGlassCrest,
} from "./ArtNouveauFrames.tsx";
import { DifficultyPointsStrip } from "./DifficultyPointsStrip.tsx";
import { PointsProgressionChart } from "./PointsProgressionChart.tsx";
import {
  ClenchedFistIcon,
  RevolverIcon,
  RifleIcon,
  StormtrooperIcon,
} from "./WrapupIcons.tsx";

export type WrapupPreviewSource = "live" | "demo" | "mock";

export interface WrapupSlideshowProps {
  data: WrapupResponse;
  currentPlayerId: string | null;
  previewSource?: WrapupPreviewSource;
  previewLoading?: boolean;
  onChangePreviewSource?: (source: WrapupPreviewSource) => void;
  onClose: () => void;
  onViewLeaderboard: () => void;
}

type SlideSpec =
  | { kind: "intro"; durationMs: number }
  | { kind: "award"; award: WrapupAward; durationMs: number }
  | { kind: "podium"; entry: WrapupPodiumEntry; durationMs: number }
  | {
      kind: "progression";
      progression: WrapupPersonalProgression;
      durationMs: number;
    }
  | { kind: "summary"; durationMs: null };

const CHAMPION_PETALS: Array<{
  id: number;
  leftPct: number;
  delayMs: number;
  durationMs: number;
  sizePx: number;
  color: string;
}> = [
  { id: 0, leftPct: 8, delayMs: 0, durationMs: 4200, sizePx: 10, color: "#E6C26E" },
  { id: 1, leftPct: 20, delayMs: 700, durationMs: 4800, sizePx: 8, color: "#FFF2C2" },
  { id: 2, leftPct: 33, delayMs: 300, durationMs: 4400, sizePx: 11, color: "#C89B3C" },
  { id: 3, leftPct: 48, delayMs: 1100, durationMs: 5000, sizePx: 9, color: "#E6C26E" },
  { id: 4, leftPct: 62, delayMs: 500, durationMs: 4300, sizePx: 10, color: "#F2DA96" },
  { id: 5, leftPct: 75, delayMs: 1400, durationMs: 4700, sizePx: 8, color: "#E6C26E" },
  { id: 6, leftPct: 86, delayMs: 200, durationMs: 4600, sizePx: 11, color: "#C89B3C" },
  { id: 7, leftPct: 93, delayMs: 950, durationMs: 5200, sizePx: 8, color: "#FFF2C2" },
];

const CHAMPION_RAYS = Array.from({ length: 16 }, (_, idx) => idx * 22.5);

function buildSlides(data: WrapupResponse): SlideSpec[] {
  const slides: SlideSpec[] = [
    { kind: "intro", durationMs: 5000 },
    { kind: "award", award: data.awards.fastestDraw, durationMs: 7000 },
    { kind: "award", award: data.awards.sharpShooter, durationMs: 7000 },
    { kind: "award", award: data.awards.trueGrit, durationMs: 7000 },
    { kind: "award", award: data.awards.stormTrooper, durationMs: 7500 },
  ];

  const byRank = new Map<number, WrapupPodiumEntry>();
  for (const entry of data.podium) {
    byRank.set(entry.rank, entry);
  }

  // Suspenseful finale order: 3rd -> 2nd -> 1st
  const third = byRank.get(3);
  if (third) {
    slides.push({ kind: "podium", entry: third, durationMs: 8000 });
  }
  const second = byRank.get(2);
  if (second) {
    slides.push({ kind: "podium", entry: second, durationMs: 8000 });
  }
  const first = byRank.get(1);
  if (first) {
    slides.push({ kind: "podium", entry: first, durationMs: 10000 });
  }

  if (data.personalProgression) {
    slides.push({
      kind: "progression",
      progression: data.personalProgression,
      durationMs: 9000,
    });
  }

  slides.push({ kind: "summary", durationMs: null });
  return slides;
}

function formatCetDateShort(dateCet: string, locale: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateCet);
  if (!match) {
    return dateCet;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  return new Intl.DateTimeFormat(locale, {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
  }).format(date);
}

function awardIcon(id: WrapupAward["id"]) {
  switch (id) {
    case "fastest_draw":
      return <RevolverIcon />;
    case "sharp_shooter":
      return <RifleIcon />;
    case "true_grit":
      return <ClenchedFistIcon />;
    case "storm_trooper":
      return <StormtrooperIcon />;
  }
}

export function WrapupSlideshow({
  data,
  currentPlayerId,
  previewSource = "live",
  previewLoading = false,
  onChangePreviewSource,
  onClose,
  onViewLeaderboard,
}: WrapupSlideshowProps) {
  const { t, locale } = useI18n();
  const titleId = `${useId()}-title`;
  const sunburstId = `${useId()}-sunburst`;
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const slides = useMemo(() => buildSlides(data), [data]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isHolding, setIsHolding] = useState(false);

  const pointerStartRef = useRef<{
    x: number;
    y: number;
    atMs: number;
    pointerId: number;
  } | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const didHoldRef = useRef(false);

  const safeIndex = Math.min(currentIndex, Math.max(0, slides.length - 1));
  const activeSlide = slides[safeIndex]!;

  useEffect(() => {
    setCurrentIndex((prev) => Math.min(prev, Math.max(0, slides.length - 1)));
  }, [slides.length]);

  useEffect(() => {
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeBtnRef.current?.focus();

    return () => {
      document.body.style.overflow = prevOverflow;
      previousFocusRef.current?.focus?.();
    };
  }, []);

  const goToSlide = useCallback(
    (nextIndex: number) => {
      const clamped = Math.max(0, Math.min(slides.length - 1, nextIndex));
      setCurrentIndex(clamped);
      setElapsedMs(0);
    },
    [slides.length],
  );

  const goNext = useCallback(() => {
    if (safeIndex < slides.length - 1) {
      setCurrentIndex(safeIndex + 1);
      setElapsedMs(0);
    }
  }, [safeIndex, slides.length]);

  const goPrev = useCallback(() => {
    if (safeIndex > 0) {
      setCurrentIndex(safeIndex - 1);
      setElapsedMs(0);
    }
  }, [safeIndex]);

  const handleReplay = useCallback(() => {
    setCurrentIndex(0);
    setElapsedMs(0);
    setIsPaused(false);
  }, []);

  const togglePause = useCallback(() => {
    setIsPaused((prev) => !prev);
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const inInteractive =
        target !== null &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT");
      if (inInteractive) {
        return;
      }

      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        goNext();
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        goPrev();
      } else if (event.key === " " || event.key === "Spacebar") {
        if (target?.tagName === "BUTTON") {
          return;
        }
        event.preventDefault();
        togglePause();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [goNext, goPrev, onClose, togglePause]);

  // Smooth requestAnimationFrame auto-advance timer
  useEffect(() => {
    const duration = activeSlide.durationMs;
    if (duration === null || isPaused || isHolding) {
      return;
    }

    let rafId = 0;
    let lastTs = performance.now();

    const tick = (nowTs: number) => {
      if (document.hidden) {
        lastTs = nowTs;
        rafId = window.requestAnimationFrame(tick);
        return;
      }

      const delta = Math.max(0, Math.min(250, nowTs - lastTs));
      lastTs = nowTs;

      setElapsedMs((prev) => {
        const next = prev + delta;
        if (next >= duration) {
          setCurrentIndex((idx) => Math.min(slides.length - 1, idx + 1));
          return 0;
        }
        return next;
      });

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [activeSlide.durationMs, isHolding, isPaused, safeIndex, slides.length]);

  useEffect(() => {
    return () => {
      if (holdTimerRef.current !== null) {
        window.clearTimeout(holdTimerRef.current);
      }
    };
  }, []);

  function clearHoldTimer() {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  }

  function isIgnoredStageTarget(target: EventTarget | null): boolean {
    if (!(target instanceof Element)) {
      return false;
    }
    return Boolean(target.closest("button, a, input, select, textarea, .wrapup-scrollable"));
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0 && event.pointerType === "mouse") {
      return;
    }
    if (isIgnoredStageTarget(event.target)) {
      return;
    }

    didHoldRef.current = false;
    pointerStartRef.current = {
      x: event.clientX,
      y: event.clientY,
      atMs: performance.now(),
      pointerId: event.pointerId,
    };

    clearHoldTimer();
    holdTimerRef.current = window.setTimeout(() => {
      didHoldRef.current = true;
      setIsHolding(true);
    }, 200);
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const start = pointerStartRef.current;
    if (!start || start.pointerId !== event.pointerId) {
      return;
    }
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.hypot(dx, dy) > 16 && !didHoldRef.current) {
      clearHoldTimer();
    }
  }

  function handlePointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    const start = pointerStartRef.current;
    pointerStartRef.current = null;
    clearHoldTimer();

    if (isHolding) {
      setIsHolding(false);
    }

    if (!start || start.pointerId !== event.pointerId) {
      return;
    }

    if (didHoldRef.current) {
      didHoldRef.current = false;
      return;
    }

    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) {
      if (dx < 0) {
        goNext();
      } else {
        goPrev();
      }
      return;
    }

    // Short tap on left 25% -> previous, right 75% -> next (except on summary)
    if (Math.hypot(dx, dy) < 12 && activeSlide.kind !== "summary") {
      const rect = event.currentTarget.getBoundingClientRect();
      const relX = (event.clientX - rect.left) / Math.max(1, rect.width);
      if (relX < 0.25) {
        goPrev();
      } else {
        goNext();
      }
    }
  }

  function handlePointerCancel() {
    pointerStartRef.current = null;
    clearHoldTimer();
    didHoldRef.current = false;
    setIsHolding(false);
  }

  function renderAwardContent(award: WrapupAward) {
    const copy =
      award.id === "fastest_draw"
        ? t.wrapup.awards.fastestDraw
        : award.id === "sharp_shooter"
          ? t.wrapup.awards.sharpShooter
          : award.id === "true_grit"
            ? t.wrapup.awards.trueGrit
            : t.wrapup.awards.stormTrooper;

    const firstWinner = award.winners[0];
    const hasTie = award.winners.length > 1;
    const stormExamples =
      award.id === "storm_trooper"
        ? award.winners.flatMap((w) => w.examples ?? []).slice(0, 3)
        : [];

    const primaryStat = firstWinner
      ? award.id === "fastest_draw"
        ? t.wrapup.awards.fastestDraw.stat(firstWinner.statValue)
        : award.id === "sharp_shooter"
          ? t.wrapup.awards.sharpShooter.stat(firstWinner.statValue)
          : award.id === "true_grit"
            ? t.wrapup.awards.trueGrit.stat(firstWinner.statValue)
            : t.wrapup.awards.stormTrooper.stat(firstWinner.statValue)
      : null;

    return (
      <div className="wrapup-slide-body wrapup-award-body">
        <p className="wrapup-kicker">{copy.kicker}</p>
        <div className="wrapup-icon-wrap">{awardIcon(award.id)}</div>
        <h2 id={titleId} className="wrapup-title">
          {copy.title}
        </h2>
        <OrnamentalDivider variant="gold" className="wrapup-divider" />
        <p className="wrapup-subtitle">{copy.subtitle}</p>

        {award.winners.length === 0 ? (
          <p className="wrapup-unclaimed">{t.wrapup.awards.unclaimed}</p>
        ) : (
          <div className="wrapup-winner-panel">
            {hasTie && (
              <span className="wrapup-tie-pill">{t.wrapup.awards.tieLabel}</span>
            )}
            <div className="wrapup-winners-list">
              {award.winners.map((winner) => {
                const isYou =
                  currentPlayerId !== null && winner.playerId === currentPlayerId;
                return (
                  <div key={winner.playerId} className="wrapup-winner-row">
                    <span className="wrapup-winner-name">{winner.displayName}</span>
                    {isYou && (
                      <span className="you-badge">{t.wrapup.podium.youBadge}</span>
                    )}
                  </div>
                );
              })}
            </div>
            {primaryStat && (
              <p className="wrapup-stat-callout">{primaryStat}</p>
            )}
            {award.id === "sharp_shooter" && firstWinner && (
              <p className="wrapup-stat-detail">
                {t.wrapup.awards.sharpShooter.accuracy(
                  firstWinner.correctCount,
                  firstWinner.answeredCount,
                )}
              </p>
            )}
            {award.id === "true_grit" && firstWinner && (
              <p className="wrapup-stat-detail">
                {t.wrapup.awards.trueGrit.correctNote(firstWinner.correctCount)}
              </p>
            )}
          </div>
        )}

        {award.id === "sharp_shooter" &&
          award.minAnswersThreshold !== undefined && (
            <p className="wrapup-threshold-note">
              {t.wrapup.awards.sharpShooter.thresholdNote(
                award.minAnswersThreshold,
              )}
            </p>
          )}

        {award.id === "storm_trooper" && stormExamples.length > 0 && (
          <div className="wrapup-typo-section wrapup-scrollable">
            <p className="wrapup-section-label">
              {t.wrapup.awards.stormTrooper.examplesHeading}
            </p>
            <ul className="wrapup-typo-list">
              {stormExamples.map((ex, idx) => (
                <li
                  key={`${ex.songRank}-${ex.submittedText}-${idx}`}
                  className="wrapup-typo-chip"
                >
                  <span className="wrapup-typo-rank">
                    {t.wrapup.awards.stormTrooper.songRankTag(ex.songRank)}
                  </span>
                  <span className="wrapup-typo-submitted">
                    &ldquo;{ex.submittedText}&rdquo;
                  </span>
                  <span className="wrapup-typo-arrow" aria-hidden="true">
                    &rarr;
                  </span>
                  <span className="wrapup-typo-official">
                    {ex.officialAnswer}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    );
  }

  function renderPodiumContent(entry: WrapupPodiumEntry) {
    const isChampion = entry.rank === 1;
    const isYou =
      currentPlayerId !== null && entry.playerId === currentPlayerId;
    const hasChanges = entry.nameHistory.length > 1;

    return (
      <div className="wrapup-slide-body wrapup-podium-body">
        {isChampion && (
          <>
            <svg
              className="wrapup-champion-sunburst"
              viewBox="0 0 320 320"
              fill="none"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id={sunburstId} x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#FFF2C2" stopOpacity="0.85" />
                  <stop offset="50%" stopColor="#E6C26E" stopOpacity="0.35" />
                  <stop offset="100%" stopColor="#C89B3C" stopOpacity="0" />
                </linearGradient>
              </defs>
              {CHAMPION_RAYS.map((deg, idx) => (
                <path
                  key={deg}
                  d={
                    idx % 2 === 0
                      ? "M160 12L170 112L160 128L150 112Z"
                      : "M160 44L166 116L160 128L154 116Z"
                  }
                  fill={`url(#${sunburstId})`}
                  opacity={idx % 2 === 0 ? "0.7" : "0.42"}
                  transform={`rotate(${deg} 160 160)`}
                />
              ))}
            </svg>
            <div className="wrapup-champion-petals" aria-hidden="true">
              {CHAMPION_PETALS.map((petal) => {
                const style = {
                  left: `${petal.leftPct}%`,
                  width: `${petal.sizePx}px`,
                  height: `${petal.sizePx * 1.4}px`,
                  background: petal.color,
                  animationDelay: `${petal.delayMs}ms`,
                  animationDuration: `${petal.durationMs}ms`,
                } as CSSProperties;
                return (
                  <span
                    key={petal.id}
                    className="wrapup-champion-petal"
                    style={style}
                  />
                );
              })}
            </div>
          </>
        )}

        <p className="wrapup-kicker">{t.wrapup.podium.kickers[entry.rank]}</p>
        <div className="wrapup-podium-emblem">
          {isChampion ? (
            <LaurelCrown />
          ) : (
            <LaurelMedal rank={entry.rank === 2 ? 2 : 3} />
          )}
        </div>

        <h2 id={titleId} className="wrapup-podium-name">
          {entry.displayName}
        </h2>
        {isYou && (
          <span className="you-badge wrapup-you-badge">
            {t.wrapup.podium.youBadge}
          </span>
        )}

        <div className="wrapup-podium-stats">
          <span className="wrapup-points-hero">
            {formatPointsShort(t, entry.totalPoints)}
          </span>
          <span className="wrapup-points-meta">
            {t.wrapup.podium.correctOfTotal(
              entry.correctCount,
              entry.answeredCount,
            )}
          </span>
          <div className="wrapup-difficulty-chips">
            <span className="breakdown-chip breakdown-easy">
              {t.common.difficultyShort.Easy} {entry.easyCount}
            </span>
            <span className="breakdown-chip breakdown-medium">
              {t.common.difficultyShort.Medium} {entry.mediumCount}
            </span>
            <span className="breakdown-chip breakdown-hard">
              {t.common.difficultyShort.Hard} {entry.hardCount}
            </span>
          </div>
        </div>

        <OrnamentalDivider variant="gold" className="wrapup-divider" />

        <div className="wrapup-name-history wrapup-scrollable">
          <p className="wrapup-section-label">
            {t.wrapup.podium.nameJourneyHeading}
          </p>

          <ol className="wrapup-name-trail">
            {entry.nameHistory.map((name, idx) => {
              const isFirst = idx === 0;
              const isLast = idx === entry.nameHistory.length - 1 && hasChanges;
              return (
                <li key={`${idx}-${name}`} className="wrapup-name-step">
                  {idx > 0 && (
                    <span className="wrapup-name-arrow" aria-hidden="true">
                      &rarr;
                    </span>
                  )}
                  <span
                    className={`wrapup-name-pill${
                      isFirst
                        ? " wrapup-name-first"
                        : isLast
                          ? " wrapup-name-current"
                          : ""
                    }`}
                  >
                    {isFirst && (
                      <span className="wrapup-name-badge">
                        {t.wrapup.podium.originalNameBadge}
                      </span>
                    )}
                    {isLast && (
                      <span className="wrapup-name-badge wrapup-name-badge-muted">
                        {t.wrapup.podium.currentNameBadge}
                      </span>
                    )}
                    <span className="wrapup-name-text">{name}</span>
                  </span>
                </li>
              );
            })}
          </ol>

          {!hasChanges && (
            <p className="wrapup-name-unchanged">
              {t.wrapup.podium.unchangedNameNote}
            </p>
          )}
        </div>
      </div>
    );
  }

  function renderProgressionContent(progression: WrapupPersonalProgression) {
    const isYou =
      currentPlayerId !== null && progression.playerId === currentPlayerId;

    return (
      <div className="wrapup-slide-body wrapup-progression-body">
        <p className="wrapup-kicker">{t.wrapup.progression.kicker}</p>
        <h2 id={titleId} className="wrapup-title">
          {t.wrapup.progression.title}
        </h2>

        <div className="wrapup-progression-identity">
          <span className="wrapup-progression-name">
            {progression.displayName}
            {isYou && (
              <span className="you-badge wrapup-progression-you">
                {t.wrapup.podium.youBadge}
              </span>
            )}
          </span>
          <span className="wrapup-progression-score">
            {formatPointsShort(t, progression.totalPoints)}
          </span>
        </div>

        <OrnamentalDivider variant="gold" className="wrapup-divider" />

        <PointsProgressionChart
          progression={progression}
          broadcastStartUtc={data.broadcastStartUtc}
          broadcastEndUtc={data.broadcastEndUtc}
        />

        <DifficultyPointsStrip
          breakdown={progression.difficultyBreakdown}
          totalPoints={progression.totalPoints}
        />

        <div className="wrapup-progression-stats">
          <div className="wrapup-progression-stat">
            <span className="wrapup-progression-stat-label">
              {t.wrapup.progression.rankLabel}
            </span>
            <span className="wrapup-progression-stat-val">
              {t.wrapup.progression.rankValue(
                progression.rank,
                progression.totalPlayers,
              )}
            </span>
          </div>
          <div className="wrapup-progression-stat">
            <span className="wrapup-progression-stat-label">
              {t.wrapup.progression.correctLabel}
            </span>
            <span className="wrapup-progression-stat-val">
              {progression.correctCount}/{progression.answeredCount}
            </span>
          </div>
          <div className="wrapup-progression-stat">
            <span className="wrapup-progression-stat-label">
              {t.wrapup.progression.bestDayLabel}
            </span>
            {progression.bestDay ? (
              <>
                <span className="wrapup-progression-stat-val">
                  +{formatPointsShort(t, progression.bestDay.points)}
                </span>
                <span className="wrapup-progression-stat-sub">
                  {formatCetDateShort(progression.bestDay.dateCet, locale)}
                </span>
              </>
            ) : (
              <span className="wrapup-progression-stat-val">
                {t.wrapup.progression.bestDayNone}
              </span>
            )}
          </div>
        </div>
      </div>
    );
  }

  function renderSummaryContent() {
    const champion = data.podium.find((p) => p.rank === 1) ?? null;
    const summaryRows: Array<{
      label: string;
      winners: string;
      icon: "crown" | WrapupAward["id"];
    }> = [];

    if (champion) {
      summaryRows.push({
        label: t.wrapup.summary.championLabel,
        winners: champion.displayName,
        icon: "crown",
      });
    }

    const awardEntries: Array<{ award: WrapupAward; label: string }> = [
      { award: data.awards.fastestDraw, label: t.wrapup.awards.fastestDraw.title },
      { award: data.awards.sharpShooter, label: t.wrapup.awards.sharpShooter.title },
      { award: data.awards.trueGrit, label: t.wrapup.awards.trueGrit.title },
      { award: data.awards.stormTrooper, label: t.wrapup.awards.stormTrooper.title },
    ];

    for (const item of awardEntries) {
      summaryRows.push({
        label: item.label,
        winners:
          item.award.winners.length > 0
            ? item.award.winners.map((w) => w.displayName).join(", ")
            : "—",
        icon: item.award.id,
      });
    }

    return (
      <div className="wrapup-slide-body wrapup-summary-body">
        <StainedGlassCrest compact />
        <p className="wrapup-kicker">{t.wrapup.summary.kicker}</p>
        <h2 id={titleId} className="wrapup-title">
          {t.wrapup.summary.title}
        </h2>
        <p className="wrapup-subtitle">{t.wrapup.summary.subtitle}</p>
        <OrnamentalDivider variant="gold" className="wrapup-divider" />

        <ul className="wrapup-summary-list wrapup-scrollable">
          {summaryRows.map((row) => (
            <li key={row.label} className="wrapup-summary-row">
              <span className="wrapup-summary-label">{row.label}</span>
              <span className="wrapup-summary-winner">{row.winners}</span>
            </li>
          ))}
        </ul>

        <div className="wrapup-summary-actions">
          <button
            type="button"
            className="wrapup-btn-secondary"
            onClick={handleReplay}
          >
            {t.wrapup.summary.replay}
          </button>
          <button
            type="button"
            className="wrapup-btn-primary"
            onClick={onViewLeaderboard}
          >
            {t.wrapup.summary.viewLeaderboard}
          </button>
        </div>
      </div>
    );
  }

  const cardThemeClass =
    activeSlide.kind === "intro"
      ? "wrapup-card-emerald"
      : activeSlide.kind === "summary"
        ? "wrapup-card-emerald"
        : activeSlide.kind === "progression"
          ? "wrapup-card-vellum"
          : activeSlide.kind === "podium"
            ? activeSlide.entry.rank === 1
              ? "wrapup-card-gold"
              : activeSlide.entry.rank === 2
                ? "wrapup-card-silver"
                : "wrapup-card-bronze"
            : activeSlide.award.id === "true_grit"
              ? "wrapup-card-burgundy"
              : "wrapup-card-vellum";

  const cornerVariant =
    activeSlide.kind === "podium" && activeSlide.entry.rank === 3
      ? "burgundy"
      : "gold";

  const isEffectivelyPaused = isPaused || isHolding;

  return (
    <div
      className="wrapup-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-label={t.wrapup.dialogAriaLabel}
    >
      <div className="wrapup-shell">
        {data.isPreview && onChangePreviewSource && (
          <div className="wrapup-preview-bar">
            <span className="wrapup-preview-badge">
              {t.wrapup.previewBadge}
            </span>
            <div
              className="wrapup-preview-switcher"
              role="group"
              aria-label={t.wrapup.previewSourceGroupAria}
            >
              {(["live", "demo", "mock"] as const).map((src) => {
                const active = previewSource === src;
                return (
                  <button
                    key={src}
                    type="button"
                    className={`wrapup-preview-chip${
                      active ? " wrapup-preview-chip-active" : ""
                    }`}
                    onClick={() => onChangePreviewSource(src)}
                    disabled={previewLoading}
                    aria-pressed={active}
                  >
                    {t.wrapup.previewSources[src]}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div
          className={`wrapup-card ${cardThemeClass}${
            isEffectivelyPaused ? " wrapup-card-paused" : ""
          }`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerCancel}
        >
          <CornerFlourishes variant={cornerVariant} />

          {/* Top progress bar & controls */}
          <div className="wrapup-chrome-top">
            <div
              className="wrapup-progress-track"
              role="group"
              aria-label={t.wrapup.progressAriaLabel}
            >
              {slides.map((slide, idx) => {
                let pct = 0;
                if (idx < safeIndex) {
                  pct = 100;
                } else if (idx === safeIndex) {
                  pct =
                    slide.durationMs === null
                      ? 100
                      : Math.min(100, (elapsedMs / slide.durationMs) * 100);
                }
                return (
                  <button
                    key={`${slide.kind}-${idx}`}
                    type="button"
                    className="wrapup-progress-segment"
                    onClick={() => goToSlide(idx)}
                    aria-label={t.wrapup.jumpToSlideAria(idx + 1, slides.length)}
                    aria-current={idx === safeIndex ? "step" : undefined}
                  >
                    <span
                      className="wrapup-progress-fill"
                      style={{ width: `${pct.toFixed(1)}%` }}
                    />
                  </button>
                );
              })}
            </div>

            <div className="wrapup-controls-top">
              <span className="wrapup-step-counter">
                {safeIndex + 1} / {slides.length}
              </span>
              <div className="wrapup-controls-right">
                {activeSlide.durationMs !== null && (
                  <button
                    type="button"
                    className="wrapup-icon-btn"
                    onClick={togglePause}
                    aria-pressed={isPaused}
                    aria-label={isPaused ? t.wrapup.play : t.wrapup.pause}
                    title={isPaused ? t.wrapup.play : t.wrapup.pause}
                  >
                    {isPaused ? "▶" : "❚❚"}
                  </button>
                )}
                <button
                  ref={closeBtnRef}
                  type="button"
                  className="wrapup-icon-btn wrapup-close-btn"
                  onClick={onClose}
                  aria-label={t.wrapup.close}
                  title={t.wrapup.close}
                >
                  ×
                </button>
              </div>
            </div>
          </div>

          {/* Active slide content */}
          <div key={`${activeSlide.kind}-${safeIndex}`} className="wrapup-stage">
            {activeSlide.kind === "intro" && (
              <div className="wrapup-slide-body wrapup-intro-body">
                <StainedGlassCrest />
                <p className="wrapup-kicker">{t.wrapup.intro.kicker}</p>
                <h2 id={titleId} className="wrapup-title wrapup-title-lg">
                  {t.wrapup.intro.title}
                </h2>
                <OrnamentalDivider variant="gold" className="wrapup-divider" />
                <p className="wrapup-subtitle">{t.wrapup.intro.subtitle}</p>

                <div className="wrapup-intro-stats">
                  <div className="wrapup-intro-stat">
                    <span className="wrapup-intro-stat-val">
                      {data.summary.totalPlayers}
                    </span>
                    <span className="wrapup-intro-stat-label">
                      {t.wrapup.intro.statPlayers}
                    </span>
                  </div>
                  <div className="wrapup-intro-stat">
                    <span className="wrapup-intro-stat-val">
                      {data.summary.totalAnswers}
                    </span>
                    <span className="wrapup-intro-stat-label">
                      {t.wrapup.intro.statAnswers}
                    </span>
                  </div>
                  <div className="wrapup-intro-stat">
                    <span className="wrapup-intro-stat-val">
                      {data.summary.totalCorrect}
                    </span>
                    <span className="wrapup-intro-stat-label">
                      {t.wrapup.intro.statCorrect}
                    </span>
                  </div>
                  <div className="wrapup-intro-stat">
                    <span className="wrapup-intro-stat-val">
                      {data.summary.totalSpeedBonuses}
                    </span>
                    <span className="wrapup-intro-stat-label">
                      {t.wrapup.intro.statSpeedBonuses}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {activeSlide.kind === "award" &&
              renderAwardContent(activeSlide.award)}

            {activeSlide.kind === "podium" &&
              renderPodiumContent(activeSlide.entry)}

            {activeSlide.kind === "progression" &&
              renderProgressionContent(activeSlide.progression)}

            {activeSlide.kind === "summary" && renderSummaryContent()}
          </div>

          {/* Bottom navigation controls */}
          <div className="wrapup-chrome-bottom">
            <button
              type="button"
              className="wrapup-nav-btn"
              onClick={goPrev}
              disabled={safeIndex === 0}
              aria-label={t.wrapup.prev}
            >
              &larr; {t.wrapup.prev}
            </button>
            <span className="wrapup-hold-hint">{t.wrapup.holdHint}</span>
            <button
              type="button"
              className="wrapup-nav-btn"
              onClick={goNext}
              disabled={safeIndex >= slides.length - 1}
              aria-label={t.wrapup.next}
            >
              {t.wrapup.next} &rarr;
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
