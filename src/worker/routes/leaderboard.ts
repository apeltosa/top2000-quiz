import { Hono } from "hono";
import type {
  LeaderboardEntry,
  LeaderboardResponse,
} from "../../shared/types.ts";
import type { AppBindings } from "../types.ts";

interface LeaderboardRow {
  player_id: string;
  display_name: string;
  created_at: number;
  total_points: number;
  correct_count: number;
  easy_count: number;
  medium_count: number;
  hard_count: number;
  last_correct_at: number | null;
}

const LEADERBOARD_SQL = `
  SELECT
    p.id AS player_id,
    p.display_name,
    p.created_at,
    COALESCE(SUM(CASE WHEN a.is_correct = 1 THEN a.points_awarded ELSE 0 END), 0) AS total_points,
    COALESCE(SUM(CASE WHEN a.is_correct = 1 THEN 1 ELSE 0 END), 0) AS correct_count,
    COALESCE(SUM(CASE WHEN a.is_correct = 1 AND s.difficulty = 'Easy' THEN 1 ELSE 0 END), 0) AS easy_count,
    COALESCE(SUM(CASE WHEN a.is_correct = 1 AND s.difficulty = 'Medium' THEN 1 ELSE 0 END), 0) AS medium_count,
    COALESCE(SUM(CASE WHEN a.is_correct = 1 AND s.difficulty = 'Hard' THEN 1 ELSE 0 END), 0) AS hard_count,
    MAX(CASE WHEN a.is_correct = 1 THEN a.submitted_at ELSE NULL END) AS last_correct_at
  FROM players p
  LEFT JOIN answers a
    ON a.player_id = p.id AND a.is_demo = ?1
  LEFT JOIN songs s
    ON s.rank = a.song_rank
  GROUP BY p.id, p.display_name, p.created_at
  ORDER BY
    total_points DESC,
    correct_count DESC,
    CASE WHEN last_correct_at IS NULL THEN 1 ELSE 0 END ASC,
    last_correct_at ASC,
    p.created_at ASC
`;

function parseDemoParam(
  raw: string | undefined,
): { ok: true; isDemo: boolean } | { ok: false; error: string } {
  if (raw === undefined || raw === "" || raw === "0") {
    return { ok: true, isDemo: false };
  }
  if (raw === "1") {
    return { ok: true, isDemo: true };
  }
  return { ok: false, error: "demo query parameter must be 0 or 1" };
}

export function createLeaderboardRoute() {
  const route = new Hono<{ Bindings: AppBindings }>();

  route.get("/", async (c) => {
    const parsedDemo = parseDemoParam(c.req.query("demo"));
    if (!parsedDemo.ok) {
      return c.json({ error: parsedDemo.error }, 400);
    }

    const isDemoInt: 0 | 1 = parsedDemo.isDemo ? 1 : 0;

    try {
      const result = await c.env.DB.prepare(LEADERBOARD_SQL)
        .bind(isDemoInt)
        .all<LeaderboardRow>();

      const players: LeaderboardEntry[] = (result.results ?? []).map(
        (row, index) => ({
          rank: index + 1,
          playerId: row.player_id,
          displayName: row.display_name,
          totalPoints: row.total_points,
          correctCount: row.correct_count,
          easyCount: row.easy_count,
          mediumCount: row.medium_count,
          hardCount: row.hard_count,
          lastCorrectAt: row.last_correct_at,
        }),
      );

      const response: LeaderboardResponse = {
        isDemo: parsedDemo.isDemo,
        players,
      };
      return c.json(response);
    } catch (err) {
      console.error("Failed to load leaderboard:", err);
      return c.json({ error: "Failed to load leaderboard" }, 500);
    }
  });

  return route;
}
