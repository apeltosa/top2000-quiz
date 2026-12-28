import { type CSSProperties, useEffect, useId, useRef } from "react";
import type { Difficulty } from "../../shared/types.ts";
import { useI18n } from "../i18n/context.tsx";
import { formatDifficulty } from "../i18n/translations.ts";

export interface CelebrationOverlayProps {
  points: number;
  difficulty?: Difficulty;
  speedBonus?: boolean;
  doublePoints?: boolean;
  onDismiss: () => void;
}

const AUTO_DISMISS_MS = 3500;

interface PetalSpec {
  id: number;
  angleDeg: number;
  distancePx: number;
  delayMs: number;
  sizePx: number;
  color: string;
  shape: "petal" | "diamond" | "dot";
}

const PETALS: PetalSpec[] = [
  { id: 0, angleDeg: -90, distancePx: 148, delayMs: 0, sizePx: 14, color: "#E6C26E", shape: "petal" },
  { id: 1, angleDeg: -66, distancePx: 136, delayMs: 60, sizePx: 10, color: "#C89B3C", shape: "diamond" },
  { id: 2, angleDeg: -42, distancePx: 158, delayMs: 30, sizePx: 14, color: "#F2DA96", shape: "petal" },
  { id: 3, angleDeg: -18, distancePx: 142, delayMs: 85, sizePx: 8, color: "#0F4C45", shape: "dot" },
  { id: 4, angleDeg: 6, distancePx: 156, delayMs: 40, sizePx: 13, color: "#E6C26E", shape: "petal" },
  { id: 5, angleDeg: 28, distancePx: 138, delayMs: 100, sizePx: 10, color: "#6E1D34", shape: "diamond" },
  { id: 6, angleDeg: 54, distancePx: 152, delayMs: 25, sizePx: 14, color: "#C89B3C", shape: "petal" },
  { id: 7, angleDeg: 78, distancePx: 134, delayMs: 75, sizePx: 8, color: "#F2DA96", shape: "dot" },
  { id: 8, angleDeg: 102, distancePx: 152, delayMs: 50, sizePx: 14, color: "#E6C26E", shape: "petal" },
  { id: 9, angleDeg: 126, distancePx: 138, delayMs: 95, sizePx: 10, color: "#0F4C45", shape: "diamond" },
  { id: 10, angleDeg: 150, distancePx: 156, delayMs: 15, sizePx: 13, color: "#C89B3C", shape: "petal" },
  { id: 11, angleDeg: 174, distancePx: 140, delayMs: 70, sizePx: 8, color: "#6E1D34", shape: "dot" },
  { id: 12, angleDeg: -162, distancePx: 158, delayMs: 45, sizePx: 14, color: "#F2DA96", shape: "petal" },
  { id: 13, angleDeg: -138, distancePx: 136, delayMs: 90, sizePx: 10, color: "#E6C26E", shape: "diamond" },
  { id: 14, angleDeg: -114, distancePx: 150, delayMs: 20, sizePx: 13, color: "#C89B3C", shape: "petal" },
  { id: 15, angleDeg: -102, distancePx: 116, delayMs: 115, sizePx: 7, color: "#F2DA96", shape: "dot" },
];

const SUNBURST_RAYS = Array.from({ length: 16 }, (_, idx) => idx * 22.5);

export function CelebrationOverlay({
  points,
  difficulty,
  speedBonus = false,
  doublePoints = false,
  onDismiss,
}: CelebrationOverlayProps) {
  const { t } = useI18n();
  const sunburstId = `${useId()}-sunburst`;
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;

  useEffect(() => {
    const timerId = window.setTimeout(() => {
      onDismissRef.current();
    }, AUTO_DISMISS_MS);

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onDismissRef.current();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.clearTimeout(timerId);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  const pointsWord = points === 1 ? t.common.pointSingular : t.common.pointPlural;
  const difficultyLabel = difficulty
    ? formatDifficulty(t, difficulty)
    : undefined;

  const isBoosted = speedBonus || doublePoints;
  const bonusPillLabel =
    doublePoints && speedBonus
      ? t.celebration.finalDaySpeedBonusPill
      : doublePoints
        ? t.celebration.doublePointsPill
        : speedBonus
          ? t.celebration.speedBonusPill
          : null;
  const bonusPillClass =
    doublePoints && speedBonus
      ? "celebration-speed-bonus celebration-final-day-speed-bonus"
      : doublePoints
        ? "celebration-speed-bonus celebration-double-day-bonus"
        : "celebration-speed-bonus";

  return (
    <div
      className="celebration-overlay"
      role="status"
      aria-live="polite"
      aria-label={t.celebration.ariaLabel(
        points,
        pointsWord,
        difficultyLabel,
        speedBonus,
        doublePoints,
      )}
      onClick={onDismiss}
    >
      <div className="celebration-stage">
        {/* Rotating gilded Art Nouveau sunburst */}
        <svg
          className="celebration-sunburst"
          viewBox="0 0 280 280"
          fill="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={sunburstId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#FFF2C2" />
              <stop offset="50%" stopColor="#E6C26E" />
              <stop offset="100%" stopColor="#C89B3C" stopOpacity="0.25" />
            </linearGradient>
          </defs>
          {SUNBURST_RAYS.map((deg, idx) => {
            const isLong = idx % 2 === 0;
            return (
              <path
                key={deg}
                d={
                  isLong
                    ? "M140 16L147 92L140 104L133 92Z"
                    : "M140 42L144.5 96L140 105L135.5 96Z"
                }
                fill={`url(#${sunburstId})`}
                opacity={isLong ? "0.85" : "0.52"}
                transform={`rotate(${deg} 140 140)`}
              />
            );
          })}
          <circle
            cx="140"
            cy="140"
            r="96"
            stroke="#E6C26E"
            strokeWidth="1.2"
            strokeDasharray="4 4"
            opacity="0.7"
          />
        </svg>

        {/* Sparkling botanical petals & stained-glass confetti */}
        <div className="celebration-petals" aria-hidden="true">
          {PETALS.map((petal) => {
            const rad = (petal.angleDeg * Math.PI) / 180;
            const tx = Math.cos(rad) * petal.distancePx;
            const ty = Math.sin(rad) * petal.distancePx;
            const style = {
              "--petal-tx": `${tx.toFixed(1)}px`,
              "--petal-ty": `${ty.toFixed(1)}px`,
              "--petal-rot": `${petal.angleDeg + 90}deg`,
              "--petal-delay": `${petal.delayMs}ms`,
              "--petal-size": `${petal.sizePx}px`,
              "--petal-color": petal.color,
            } as CSSProperties;

            return (
              <span
                key={petal.id}
                className={`celebration-petal celebration-petal-${petal.shape}`}
                style={style}
              />
            );
          })}
        </div>

        {/* Central gilded laurel medallion */}
        <div
          className={`celebration-medallion${
            isBoosted ? " celebration-medallion-bonus" : ""
          }${doublePoints ? " celebration-medallion-final-day" : ""}`}
        >
          <svg
            className="celebration-laurel"
            viewBox="0 0 200 200"
            fill="none"
            aria-hidden="true"
          >
            <circle cx="100" cy="100" r="88" stroke="#E6C26E" strokeWidth="2.5" />
            <circle
              cx="100"
              cy="100"
              r="80"
              stroke="#C89B3C"
              strokeWidth="1.2"
              strokeDasharray="3 3"
            />
            {/* Botanical laurel arcs */}
            <path
              d="M52 146C34 126 30 92 44 64"
              stroke="#E6C26E"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
            <path
              d="M148 146C166 126 170 92 156 64"
              stroke="#E6C26E"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
            {[
              { cx: 40, cy: 76, r: -40 },
              { cx: 36, cy: 96, r: -18 },
              { cx: 37, cy: 116, r: 8 },
              { cx: 44, cy: 134, r: 30 },
              { cx: 160, cy: 76, r: 40 },
              { cx: 164, cy: 96, r: 18 },
              { cx: 163, cy: 116, r: -8 },
              { cx: 156, cy: 134, r: -30 },
            ].map((leaf) => (
              <ellipse
                key={`${leaf.cx}-${leaf.cy}`}
                cx={leaf.cx}
                cy={leaf.cy}
                rx="7"
                ry="3.2"
                fill="#E6C26E"
                opacity="0.88"
                transform={`rotate(${leaf.r} ${leaf.cx} ${leaf.cy})`}
              />
            ))}
            <path
              d="M100 10L106 20L100 30L94 20Z"
              fill="#F2DA96"
              stroke="#8F6B20"
              strokeWidth="1"
            />
          </svg>

          <div className="celebration-content">
            <span className="celebration-kicker">{t.celebration.kicker}</span>
            <span className="celebration-points">+{points}</span>
            <span className="celebration-unit">{pointsWord}</span>
            {bonusPillLabel && (
              <span className={bonusPillClass}>{bonusPillLabel}</span>
            )}
            {difficulty && difficultyLabel && (
              <span
                className={`celebration-difficulty celebration-difficulty-${difficulty.toLowerCase()}`}
              >
                {difficultyLabel}
              </span>
            )}
          </div>
          <div className="celebration-shimmer" aria-hidden="true" />
        </div>

        <p className="celebration-hint">{t.celebration.hint}</p>
      </div>
    </div>
  );
}
