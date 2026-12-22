import { Hono } from "hono";
import type { PlayerResponse } from "../../shared/types.ts";
import type { AppBindings, AppDeps } from "../types.ts";

const MAX_DISPLAY_NAME_LENGTH = 40;

interface PlayerRow {
  id: string;
  display_name: string;
  created_at: number;
}

function toPlayerResponse(row: PlayerRow): PlayerResponse {
  return {
    id: row.id,
    displayName: row.display_name,
    createdAt: row.created_at,
  };
}

async function parseDisplayNameBody(
  req: { json: () => Promise<unknown> },
): Promise<{ ok: true; displayName: string } | { ok: false; error: string }> {
  let payload: unknown;
  try {
    payload = await req.json();
  } catch {
    return { ok: false, error: "Invalid JSON body" };
  }

  if (typeof payload !== "object" || payload === null) {
    return { ok: false, error: "Display name is required" };
  }

  const rawName = (payload as { displayName?: unknown }).displayName;
  if (typeof rawName !== "string") {
    return { ok: false, error: "Display name is required" };
  }

  const displayName = rawName.trim();
  if (displayName.length === 0) {
    return { ok: false, error: "Display name cannot be empty" };
  }

  if (displayName.length > MAX_DISPLAY_NAME_LENGTH) {
    return {
      ok: false,
      error: `Display name must be ${MAX_DISPLAY_NAME_LENGTH} characters or fewer`,
    };
  }

  return { ok: true, displayName };
}

export function createPlayersRoute(deps: AppDeps = {}) {
  const now = deps.now ?? (() => new Date());
  const route = new Hono<{ Bindings: AppBindings }>();

  route.post("/", async (c) => {
    const parsed = await parseDisplayNameBody(c.req);
    if (!parsed.ok) {
      return c.json({ error: parsed.error }, 400);
    }

    const { displayName } = parsed;
    const id = crypto.randomUUID();
    const createdAt = Math.floor(now().getTime() / 1000);

    try {
      await c.env.DB.prepare(
        "INSERT INTO players (id, display_name, created_at) VALUES (?1, ?2, ?3)",
      )
        .bind(id, displayName, createdAt)
        .run();

      const response: PlayerResponse = { id, displayName, createdAt };
      return c.json(response, 201);
    } catch (err) {
      console.error("Failed to create player:", err);
      return c.json({ error: "Failed to create player" }, 500);
    }
  });

  route.get("/:id", async (c) => {
    const id = c.req.param("id");
    try {
      const row = await c.env.DB.prepare(
        "SELECT id, display_name, created_at FROM players WHERE id = ?1",
      )
        .bind(id)
        .first<PlayerRow>();

      if (!row) {
        return c.json({ error: "Player not found" }, 404);
      }

      return c.json(toPlayerResponse(row));
    } catch (err) {
      console.error("Failed to load player:", err);
      return c.json({ error: "Failed to load player" }, 500);
    }
  });

  route.patch("/:id", async (c) => {
    const parsed = await parseDisplayNameBody(c.req);
    if (!parsed.ok) {
      return c.json({ error: parsed.error }, 400);
    }

    const id = c.req.param("id");
    try {
      const row = await c.env.DB.prepare(
        `UPDATE players
         SET display_name = ?1
         WHERE id = ?2
         RETURNING id, display_name, created_at`,
      )
        .bind(parsed.displayName, id)
        .first<PlayerRow>();

      if (!row) {
        return c.json({ error: "Player not found" }, 404);
      }

      return c.json(toPlayerResponse(row));
    } catch (err) {
      console.error("Failed to update player:", err);
      return c.json({ error: "Failed to update player" }, 500);
    }
  });

  return route;
}
