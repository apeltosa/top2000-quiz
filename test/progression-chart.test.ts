import { describe, expect, it } from "vitest";
import {
  buildProgressionChartModel,
  CHART_HEIGHT,
  CHART_PAD,
  CHART_WIDTH,
  computeNiceYAxis,
} from "../src/shared/progression-chart.ts";
import type { WrapupProgressionPoint } from "../src/shared/types.ts";

const BROADCAST_START_UTC = Date.UTC(2026, 11, 24, 23, 0, 0) / 1000; // Dec 25 00:00 CET
const BROADCAST_END_UTC = Date.UTC(2026, 11, 31, 23, 0, 0) / 1000; // Jan 1 00:00 CET

function makePoint(
  overrides: Partial<WrapupProgressionPoint> & {
    submittedAt: number;
    cumulativePoints: number;
  },
): WrapupProgressionPoint {
  return {
    songRank: overrides.songRank ?? 1000,
    submittedAt: overrides.submittedAt,
    pointsAwarded: overrides.pointsAwarded ?? overrides.cumulativePoints,
    cumulativePoints: overrides.cumulativePoints,
    speedBonus: overrides.speedBonus ?? false,
    doublePoints: overrides.doublePoints ?? false,
    dateCet: overrides.dateCet ?? "2026-12-25",
    difficulty: overrides.difficulty ?? "Medium",
  };
}

describe("computeNiceYAxis", () => {
  it("returns clean integer ticks starting at 0 with yMax >= maxValue", () => {
    expect(computeNiceYAxis(0)).toEqual({ yMax: 10, ticks: [0, 5, 10] });

    for (const maxVal of [1, 3, 12, 47, 298, 342, 1250]) {
      const axis = computeNiceYAxis(maxVal);
      expect(axis.yMax).toBeGreaterThanOrEqual(maxVal);
      expect(axis.ticks[0]).toBe(0);
      expect(axis.ticks[axis.ticks.length - 1]).toBe(axis.yMax);
      expect(axis.ticks.length).toBeGreaterThanOrEqual(2);
      expect(axis.ticks.length).toBeLessThanOrEqual(6);
      for (const tick of axis.ticks) {
        expect(Number.isInteger(tick)).toBe(true);
      }
      // Constant spacing between ticks
      const step = axis.ticks[1]! - axis.ticks[0]!;
      expect(step).toBeGreaterThanOrEqual(1);
      for (let i = 1; i < axis.ticks.length; i += 1) {
        expect(axis.ticks[i]! - axis.ticks[i - 1]!).toBe(step);
      }
    }
  });
});

describe("buildProgressionChartModel", () => {
  const plotLeft = CHART_PAD.left;
  const plotRight = CHART_WIDTH - CHART_PAD.right;
  const plotBottom = CHART_HEIGHT - CHART_PAD.bottom;

  it("handles empty points in broadcast mode with day ticks and Final Day band", () => {
    const model = buildProgressionChartModel({
      points: [],
      broadcastStartUtc: BROADCAST_START_UTC,
      broadcastEndUtc: BROADCAST_END_UTC,
    });

    expect(model.mode).toBe("broadcast");
    expect(model.linePath).toBe("");
    expect(model.areaPath).toBe("");
    expect(model.plotPoints).toEqual([]);
    expect(model.finalPoint).toBeNull();
    expect(model.dayGridLinesX).toHaveLength(6); // Dec 26..Dec 31 interior boundaries
    expect(model.xTicks.map((t) => t.kind)).toEqual(["day", "day", "day", "day"]);
    expect(model.finalDayBand).not.toBeNull();
    expect(model.finalDayBand!.width).toBeGreaterThan(0);
    expect(model.finalDayBand!.x + model.finalDayBand!.width).toBeCloseTo(
      plotRight,
      1,
    );
  });

  it("builds a step-after path extending to the end of broadcast for a single point", () => {
    const midUtc = BROADCAST_START_UTC + 3 * 86400;
    const model = buildProgressionChartModel({
      points: [makePoint({ submittedAt: midUtc, pointsAwarded: 4, cumulativePoints: 4 })],
      broadcastStartUtc: BROADCAST_START_UTC,
      broadcastEndUtc: BROADCAST_END_UTC,
    });

    expect(model.mode).toBe("broadcast");
    expect(model.plotPoints).toHaveLength(1);
    const pt = model.plotPoints[0]!;
    expect(model.finalPoint).toEqual(pt);
    expect(model.linePath).toBe(
      `M ${plotLeft} ${plotBottom} H ${pt.x} V ${pt.y} H ${plotRight}`,
    );
    expect(model.areaPath).toBe(
      `${model.linePath} V ${plotBottom} H ${plotLeft} Z`,
    );
  });

  it("maps multi-day points monotonically with Final Day highlight band", () => {
    const points: WrapupProgressionPoint[] = [
      makePoint({
        songRank: 1990,
        submittedAt: Date.UTC(2026, 11, 25, 10, 0) / 1000,
        pointsAwarded: 2,
        cumulativePoints: 2,
        dateCet: "2026-12-25",
      }),
      makePoint({
        songRank: 1200,
        submittedAt: Date.UTC(2026, 11, 27, 14, 0) / 1000,
        pointsAwarded: 6,
        cumulativePoints: 8,
        speedBonus: true,
        dateCet: "2026-12-27",
      }),
      makePoint({
        songRank: 20,
        submittedAt: Date.UTC(2026, 11, 31, 18, 0) / 1000,
        pointsAwarded: 12,
        cumulativePoints: 20,
        speedBonus: true,
        doublePoints: true,
        dateCet: "2026-12-31",
      }),
    ];

    const model = buildProgressionChartModel({
      points,
      broadcastStartUtc: BROADCAST_START_UTC,
      broadcastEndUtc: BROADCAST_END_UTC,
    });

    expect(model.mode).toBe("broadcast");
    expect(model.finalDayBand).not.toBeNull();
    // SVG y coordinates decrease (move upward) as cumulative points grow
    expect(model.plotPoints[1]!.y).toBeLessThan(model.plotPoints[0]!.y);
    expect(model.plotPoints[2]!.y).toBeLessThan(model.plotPoints[1]!.y);
    expect(model.plotPoints[2]!.x).toBeGreaterThanOrEqual(model.finalDayBand!.x);
    expect(model.areaPath.endsWith(`V ${plotBottom} H ${plotLeft} Z`)).toBe(true);
    expect(model.linePath.startsWith(`M ${plotLeft} ${plotBottom}`)).toBe(true);
  });

  it("switches to session mode for out-of-window demo timestamps and handles single/identical timestamps without NaN", () => {
    const outOfWindowBase = Date.UTC(2026, 11, 20, 12, 0) / 1000;

    // Multiple distinct out-of-window timestamps
    const distinctModel = buildProgressionChartModel({
      points: [
        makePoint({ songRank: 2000, submittedAt: outOfWindowBase, pointsAwarded: 2, cumulativePoints: 2 }),
        makePoint({ songRank: 1500, submittedAt: outOfWindowBase + 300, pointsAwarded: 3, cumulativePoints: 5 }),
      ],
      broadcastStartUtc: BROADCAST_START_UTC,
      broadcastEndUtc: BROADCAST_END_UTC,
    });
    expect(distinctModel.mode).toBe("session");
    expect(distinctModel.finalDayBand).toBeNull();
    expect(distinctModel.dayGridLinesX).toEqual([]);
    expect(distinctModel.xTicks.map((t) => t.kind)).toEqual(["timestamp", "timestamp"]);
    expect(distinctModel.linePath).not.toContain("NaN");
    expect(distinctModel.areaPath).not.toContain("NaN");

    // Identical timestamps
    const sameTsModel = buildProgressionChartModel({
      points: [
        makePoint({ songRank: 2000, submittedAt: outOfWindowBase, pointsAwarded: 2, cumulativePoints: 2 }),
        makePoint({ songRank: 1999, submittedAt: outOfWindowBase, pointsAwarded: 3, cumulativePoints: 5 }),
      ],
      broadcastStartUtc: BROADCAST_START_UTC,
      broadcastEndUtc: BROADCAST_END_UTC,
    });
    expect(sameTsModel.mode).toBe("session");
    expect(sameTsModel.finalDayBand).toBeNull();
    expect(sameTsModel.xTicks.map((t) => t.kind)).toEqual(["rank", "rank"]);
    expect(sameTsModel.plotPoints[1]!.x).toBeGreaterThan(sameTsModel.plotPoints[0]!.x);
    expect(sameTsModel.linePath).not.toContain("NaN");

    // Single out-of-window point
    const singleModel = buildProgressionChartModel({
      points: [
        makePoint({ songRank: 42, submittedAt: outOfWindowBase, pointsAwarded: 4, cumulativePoints: 4 }),
      ],
      broadcastStartUtc: BROADCAST_START_UTC,
      broadcastEndUtc: BROADCAST_END_UTC,
    });
    expect(singleModel.mode).toBe("session");
    expect(singleModel.xTicks).toHaveLength(1);
    expect(singleModel.xTicks[0]!.kind).toBe("rank");
    expect(singleModel.finalPoint).toEqual(singleModel.plotPoints[0]);
    expect(singleModel.linePath).not.toContain("NaN");
  });
});
