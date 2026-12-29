import {
  DOUBLE_POINTS_END_UTC,
  DOUBLE_POINTS_START_UTC,
} from "./constants.ts";
import type { WrapupProgressionPoint } from "./types.ts";

export const CHART_WIDTH = 380;
export const CHART_HEIGHT = 205;
export const CHART_PAD = {
  top: 18,
  right: 16,
  bottom: 28,
  left: 40,
} as const;

const DAY_SEC = 86400;
const BROADCAST_TOLERANCE_SEC = 3600;

export interface ChartYTick {
  y: number;
  value: number;
}

export type ChartXTick =
  | { x: number; kind: "day"; utcSec: number }
  | { x: number; kind: "timestamp"; utcSec: number }
  | { x: number; kind: "rank"; songRank: number };

export interface ChartPlotPoint {
  x: number;
  y: number;
  songRank: number;
  submittedAt: number;
  pointsAwarded: number;
  cumulativePoints: number;
  speedBonus: boolean;
  doublePoints: boolean;
  dateCet: string;
}

export interface ChartBand {
  x: number;
  width: number;
}

export interface ProgressionChartModel {
  mode: "broadcast" | "session";
  plotLeft: number;
  plotRight: number;
  plotTop: number;
  plotBottom: number;
  plotWidth: number;
  plotHeight: number;
  xMin: number;
  xMax: number;
  yMax: number;
  yTicks: ChartYTick[];
  xTicks: ChartXTick[];
  dayGridLinesX: number[];
  finalDayBand: ChartBand | null;
  plotPoints: ChartPlotPoint[];
  finalPoint: ChartPlotPoint | null;
  linePath: string;
  areaPath: string;
}

function roundCoord(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Compute clean integer Y-axis ticks starting at 0 with yMax >= maxValue.
 */
export function computeNiceYAxis(maxValue: number): {
  yMax: number;
  ticks: number[];
} {
  if (!Number.isFinite(maxValue) || maxValue <= 0) {
    return { yMax: 10, ticks: [0, 5, 10] };
  }

  const targetIntervals = 4;
  const roughStep = maxValue / targetIntervals;
  const exponent = Math.floor(Math.log10(roughStep));
  const magnitude = 10 ** exponent;
  const candidates = [1, 2, 2.5, 5, 10];

  let step = Math.max(1, Math.ceil(roughStep));
  for (const factor of candidates) {
    const rawStep = magnitude * factor;
    if (rawStep < roughStep) {
      continue;
    }
    const candidateStep = Math.round(rawStep);
    if (candidateStep >= 1 && Number.isInteger(rawStep)) {
      step = candidateStep;
      break;
    }
  }

  // Fallback for ranges where 2.5 * 10^0 = 2.5 is non-integer: prefer clean integers >= 1
  if (step < roughStep) {
    step = Math.max(1, Math.ceil(roughStep));
  }

  let yMax = Math.ceil(maxValue / step) * step;
  if (yMax < maxValue) {
    yMax += step;
  }

  // If the step produced > 5 intervals (e.g. roughStep landed just above a non-integer 2.5),
  // bump to the next integer factor so tick labels remain uncluttered.
  while (yMax / step > 5) {
    step = Math.max(step + 1, Math.ceil(maxValue / 4));
    yMax = Math.ceil(maxValue / step) * step;
  }

  const ticks: number[] = [];
  for (let v = 0; v <= yMax; v += step) {
    ticks.push(v);
  }
  return { yMax, ticks };
}

export function buildProgressionChartModel(params: {
  points: WrapupProgressionPoint[];
  broadcastStartUtc: number | null;
  broadcastEndUtc: number | null;
}): ProgressionChartModel {
  const { points, broadcastStartUtc, broadcastEndUtc } = params;

  const plotLeft = CHART_PAD.left;
  const plotRight = CHART_WIDTH - CHART_PAD.right;
  const plotTop = CHART_PAD.top;
  const plotBottom = CHART_HEIGHT - CHART_PAD.bottom;
  const plotWidth = plotRight - plotLeft;
  const plotHeight = plotBottom - plotTop;

  const hasValidBroadcastBounds =
    broadcastStartUtc !== null &&
    broadcastEndUtc !== null &&
    broadcastEndUtc > broadcastStartUtc;

  const allInsideBroadcast =
    hasValidBroadcastBounds &&
    (points.length === 0 ||
      points.every(
        (pt) =>
          pt.submittedAt >= broadcastStartUtc - BROADCAST_TOLERANCE_SEC &&
          pt.submittedAt <= broadcastEndUtc + BROADCAST_TOLERANCE_SEC,
      ));

  const mode: "broadcast" | "session" = allInsideBroadcast
    ? "broadcast"
    : "session";

  const maxPoints =
    points.length > 0
      ? Math.max(...points.map((pt) => pt.cumulativePoints))
      : 0;
  const { yMax, ticks: yTickValues } = computeNiceYAxis(maxPoints);

  const mapY = (value: number): number =>
    roundCoord(plotBottom - (value / yMax) * plotHeight);

  const yTicks: ChartYTick[] = yTickValues.map((value) => ({
    y: mapY(value),
    value,
  }));

  let xMin: number;
  let xMax: number;
  let xTicks: ChartXTick[] = [];
  let dayGridLinesX: number[] = [];
  let finalDayBand: ChartBand | null = null;
  let plotPoints: ChartPlotPoint[] = [];

  if (mode === "broadcast") {
    xMin = broadcastStartUtc!;
    xMax = broadcastEndUtc!;
    const span = xMax - xMin;
    const mapX = (utcSec: number): number => {
      const clamped = Math.max(xMin, Math.min(xMax, utcSec));
      return roundCoord(plotLeft + ((clamped - xMin) / span) * plotWidth);
    };

    for (let t = xMin + DAY_SEC; t < xMax; t += DAY_SEC) {
      dayGridLinesX.push(mapX(t));
    }

    const tickStepSec = span <= 2 * DAY_SEC ? DAY_SEC : 2 * DAY_SEC;
    for (let t = xMin; t <= xMax; t += tickStepSec) {
      xTicks.push({ x: mapX(t), kind: "day", utcSec: t });
    }

    const bandStart = Math.max(xMin, DOUBLE_POINTS_START_UTC);
    const bandEnd = Math.min(xMax, DOUBLE_POINTS_END_UTC);
    if (bandEnd > bandStart) {
      const bandX = mapX(bandStart);
      const bandRight = mapX(bandEnd);
      if (bandRight > bandX) {
        finalDayBand = {
          x: bandX,
          width: roundCoord(bandRight - bandX),
        };
      }
    }

    plotPoints = points.map((pt) => ({
      x: mapX(pt.submittedAt),
      y: mapY(pt.cumulativePoints),
      songRank: pt.songRank,
      submittedAt: pt.submittedAt,
      pointsAwarded: pt.pointsAwarded,
      cumulativePoints: pt.cumulativePoints,
      speedBonus: pt.speedBonus,
      doublePoints: pt.doublePoints,
      dateCet: pt.dateCet,
    }));
  } else {
    if (points.length === 0) {
      xMin = 0;
      xMax = 1;
      xTicks = [];
      plotPoints = [];
    } else {
      const first = points[0]!;
      const last = points[points.length - 1]!;
      if (last.submittedAt > first.submittedAt) {
        const minT = first.submittedAt;
        const maxT = last.submittedAt;
        const pad = Math.max(1, (maxT - minT) * 0.05);
        xMin = minT - pad;
        xMax = maxT;
        const span = xMax - xMin;
        const mapX = (utcSec: number): number =>
          roundCoord(plotLeft + ((utcSec - xMin) / span) * plotWidth);

        plotPoints = points.map((pt) => ({
          x: mapX(pt.submittedAt),
          y: mapY(pt.cumulativePoints),
          songRank: pt.songRank,
          submittedAt: pt.submittedAt,
          pointsAwarded: pt.pointsAwarded,
          cumulativePoints: pt.cumulativePoints,
          speedBonus: pt.speedBonus,
          doublePoints: pt.doublePoints,
          dateCet: pt.dateCet,
        }));

        xTicks = [
          { x: mapX(first.submittedAt), kind: "timestamp", utcSec: first.submittedAt },
          { x: mapX(last.submittedAt), kind: "timestamp", utcSec: last.submittedAt },
        ];
      } else {
        xMin = 0;
        xMax = points.length;
        plotPoints = points.map((pt, idx) => ({
          x: roundCoord(
            plotLeft + ((idx + 1) / (points.length + 0.5)) * plotWidth,
          ),
          y: mapY(pt.cumulativePoints),
          songRank: pt.songRank,
          submittedAt: pt.submittedAt,
          pointsAwarded: pt.pointsAwarded,
          cumulativePoints: pt.cumulativePoints,
          speedBonus: pt.speedBonus,
          doublePoints: pt.doublePoints,
          dateCet: pt.dateCet,
        }));

        if (points.length === 1) {
          xTicks = [
            { x: plotPoints[0]!.x, kind: "rank", songRank: first.songRank },
          ];
        } else {
          xTicks = [
            { x: plotPoints[0]!.x, kind: "rank", songRank: first.songRank },
            {
              x: plotPoints[plotPoints.length - 1]!.x,
              kind: "rank",
              songRank: last.songRank,
            },
          ];
        }
      }
    }
  }

  let linePath = "";
  let areaPath = "";
  const finalPoint =
    plotPoints.length > 0 ? plotPoints[plotPoints.length - 1]! : null;

  if (plotPoints.length > 0) {
    // Coalesce consecutive points landing on the same rounded X, keeping the latest (highest) Y.
    const coalesced: Array<{ x: number; y: number }> = [];
    for (const pt of plotPoints) {
      const rx = roundCoord(pt.x);
      const ry = roundCoord(pt.y);
      const prev = coalesced[coalesced.length - 1];
      if (prev && prev.x === rx) {
        prev.y = ry;
      } else {
        coalesced.push({ x: rx, y: ry });
      }
    }

    const segments: string[] = [`M ${plotLeft} ${plotBottom}`];
    for (const pt of coalesced) {
      segments.push(`H ${pt.x}`, `V ${pt.y}`);
    }

    const lastCoalesced = coalesced[coalesced.length - 1]!;
    if (mode === "broadcast" && lastCoalesced.x < plotRight) {
      segments.push(`H ${plotRight}`);
    }

    linePath = segments.join(" ");
    areaPath = `${linePath} V ${plotBottom} H ${plotLeft} Z`;
  }

  return {
    mode,
    plotLeft,
    plotRight,
    plotTop,
    plotBottom,
    plotWidth,
    plotHeight,
    xMin,
    xMax,
    yMax,
    yTicks,
    xTicks,
    dayGridLinesX,
    finalDayBand,
    plotPoints,
    finalPoint,
    linePath,
    areaPath,
  };
}
