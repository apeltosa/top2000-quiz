import { useId, useMemo } from "react";
import {
  buildProgressionChartModel,
  CHART_HEIGHT,
  CHART_WIDTH,
  type ChartXTick,
} from "../../shared/progression-chart.ts";
import type { WrapupPersonalProgression } from "../../shared/types.ts";
import { useI18n } from "../i18n/context.tsx";

export interface PointsProgressionChartProps {
  progression: WrapupPersonalProgression;
  broadcastStartUtc: number | null;
  broadcastEndUtc: number | null;
}

export function PointsProgressionChart({
  progression,
  broadcastStartUtc,
  broadcastEndUtc,
}: PointsProgressionChartProps) {
  const { t, locale } = useI18n();
  const uid = useId();
  const areaGradId = `${uid}-area`;
  const finalBandGradId = `${uid}-final-band`;

  const model = useMemo(
    () =>
      buildProgressionChartModel({
        points: progression.points,
        broadcastStartUtc,
        broadcastEndUtc,
      }),
    [progression.points, broadcastStartUtc, broadcastEndUtc],
  );

  const dayFormatter = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        timeZone: "Europe/Amsterdam",
        day: "numeric",
        month: "short",
      }),
    [locale],
  );

  const timeFormatter = useMemo(() => {
    const span = model.xMax - model.xMin;
    if (span >= 86400) {
      return new Intl.DateTimeFormat(locale, {
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      });
    }
    return new Intl.DateTimeFormat(locale, {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
  }, [locale, model.xMax, model.xMin]);

  function formatXTick(tick: ChartXTick): string {
    if (tick.kind === "day") {
      return dayFormatter.format(new Date(tick.utcSec * 1000));
    }
    if (tick.kind === "timestamp") {
      return timeFormatter.format(new Date(tick.utcSec * 1000));
    }
    return `#${tick.songRank}`;
  }

  const hasPoints = progression.points.length > 0;
  const showDots = model.plotPoints.length <= 35;
  const ariaLabel = hasPoints
    ? t.wrapup.progression.chartAriaLabel(
        progression.totalPoints,
        progression.correctCount,
        progression.rank,
        progression.totalPlayers,
      )
    : t.wrapup.progression.chartEmptyAriaLabel;

  const emptyMessage =
    progression.answeredCount === 0
      ? t.wrapup.progression.emptyNoAnswers
      : t.wrapup.progression.emptyZeroPoints;

  return (
    <div className="wrapup-chart-panel">
      <svg
        className="wrapup-chart-svg"
        viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
        role="img"
        aria-label={ariaLabel}
      >
        <defs>
          <linearGradient id={areaGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0f4c45" stopOpacity="0.34" />
            <stop offset="58%" stopColor="#c89b3c" stopOpacity="0.2" />
            <stop offset="100%" stopColor="#c89b3c" stopOpacity="0.03" />
          </linearGradient>
          <linearGradient id={finalBandGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#6e1d34" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#c89b3c" stopOpacity="0.08" />
          </linearGradient>
        </defs>

        {/* Final Day 2x highlight band */}
        {model.finalDayBand && (
          <g className="wrapup-chart-final-band" aria-hidden="true">
            <rect
              x={model.finalDayBand.x}
              y={model.plotTop}
              width={model.finalDayBand.width}
              height={model.plotHeight}
              fill={`url(#${finalBandGradId})`}
            />
            <line
              x1={model.finalDayBand.x}
              y1={model.plotTop}
              x2={model.finalDayBand.x}
              y2={model.plotBottom}
              stroke="#6e1d34"
              strokeWidth="1"
              strokeDasharray="3 3"
              opacity="0.45"
            />
            <text
              x={model.finalDayBand.x + model.finalDayBand.width / 2}
              y={model.plotTop - 5}
              textAnchor="middle"
              className="wrapup-chart-final-label"
            >
              {t.wrapup.progression.finalDayShort}
            </text>
          </g>
        )}

        {/* Horizontal gridlines + Y labels */}
        {model.yTicks.map((tick) => {
          const isBaseline = tick.value === 0;
          return (
            <g key={tick.value} aria-hidden="true">
              <line
                x1={model.plotLeft}
                y1={tick.y}
                x2={model.plotRight}
                y2={tick.y}
                stroke={isBaseline ? "#8f6b20" : "#c89b3c"}
                strokeWidth={isBaseline ? 1.2 : 0.8}
                strokeDasharray={isBaseline ? undefined : "3 3"}
                opacity={isBaseline ? 0.65 : 0.34}
              />
              <text
                x={model.plotLeft - 7}
                y={tick.y + 3.5}
                textAnchor="end"
                className="wrapup-chart-axis-label"
              >
                {tick.value}
              </text>
            </g>
          );
        })}

        {/* Vertical day divider gridlines */}
        {model.dayGridLinesX.map((x) => (
          <line
            key={x}
            x1={x}
            y1={model.plotTop}
            x2={x}
            y2={model.plotBottom}
            stroke="#c89b3c"
            strokeWidth="0.7"
            opacity="0.22"
            aria-hidden="true"
          />
        ))}

        {/* X axis ticks + labels */}
        {model.xTicks.map((tick, idx) => {
          let anchor: "start" | "middle" | "end" = "middle";
          if (idx === 0 && tick.x <= model.plotLeft + 18) {
            anchor = "start";
          } else if (
            idx === model.xTicks.length - 1 &&
            tick.x >= model.plotRight - 18
          ) {
            anchor = "end";
          }
          const key =
            tick.kind === "rank"
              ? `rank-${tick.songRank}-${idx}`
              : `${tick.kind}-${tick.utcSec}-${idx}`;
          return (
            <g key={key} aria-hidden="true">
              <line
                x1={tick.x}
                y1={model.plotBottom}
                x2={tick.x}
                y2={model.plotBottom + 4}
                stroke="#8f6b20"
                strokeWidth="1"
                opacity="0.55"
              />
              <text
                x={tick.x}
                y={model.plotBottom + 16}
                textAnchor={anchor}
                className="wrapup-chart-axis-label"
              >
                {formatXTick(tick)}
              </text>
            </g>
          );
        })}

        {/* Plot data or empty baseline */}
        {hasPoints ? (
          <>
            <path
              className="wrapup-chart-area"
              d={model.areaPath}
              fill={`url(#${areaGradId})`}
            />
            <path
              className="wrapup-chart-line"
              d={model.linePath}
              fill="none"
              stroke="#0f4c45"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              pathLength={100}
            />
            {showDots &&
              model.plotPoints.map((pt, idx) => {
                const isLast = idx === model.plotPoints.length - 1;
                if (isLast) {
                  return null;
                }
                const fill = pt.doublePoints
                  ? "#6e1d34"
                  : pt.speedBonus
                    ? "#c89b3c"
                    : "#0f4c45";
                const r = pt.doublePoints || pt.speedBonus ? 2.6 : 2.1;
                return (
                  <circle
                    key={`${pt.songRank}-${pt.submittedAt}-${idx}`}
                    cx={pt.x}
                    cy={pt.y}
                    r={r}
                    fill={fill}
                    stroke="#fbf7ec"
                    strokeWidth="0.9"
                  />
                );
              })}
            {model.finalPoint && (
              <g className="wrapup-chart-final-marker" aria-hidden="true">
                <circle
                  className="wrapup-chart-final-halo"
                  cx={model.finalPoint.x}
                  cy={model.finalPoint.y}
                  r="8.5"
                  fill="#e6c26e"
                  opacity="0.45"
                />
                <circle
                  cx={model.finalPoint.x}
                  cy={model.finalPoint.y}
                  r="4.2"
                  fill="#0f4c45"
                  stroke="#fff2c2"
                  strokeWidth="1.8"
                />
              </g>
            )}
          </>
        ) : (
          <line
            x1={model.plotLeft}
            y1={model.plotBottom}
            x2={model.plotRight}
            y2={model.plotBottom}
            stroke="#8f6b20"
            strokeWidth="1.6"
            strokeDasharray="4 4"
            opacity="0.55"
            aria-hidden="true"
          />
        )}
      </svg>

      {!hasPoints && (
        <div className="wrapup-chart-empty-pill">
          <span>{emptyMessage}</span>
        </div>
      )}
    </div>
  );
}
