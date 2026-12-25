import { Hono } from "hono";
import { MAX_DISPLAY_NAME_LENGTH } from "../../shared/constants.ts";
import { isRecord } from "../../shared/guards.ts";
import type { PlayerResponse } from "../../shared/types.ts";
import type { AppBindings, AppDeps } from "../types.ts";
import { logInfo } from "../utils/log.ts";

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
): Promise<
  | { ok: true; displayName: string }
  | { ok: false; error: string; code?: string }
> {
  let payload: unknown;
  try {
    payload = await req.json();
  } catch {
    return { ok: false, error: "Invalid JSON body" };
  }

  if (!isRecord(payload)) {
    return {
      ok: false,
      error: "Display name is required",
      code: "DISPLAY_NAME_EMPTY",
    };
  }

  const rawName = payload.displayName;
  if (typeof rawName !== "string") {
    return {
      ok: false,
      error: "Display name is required",
      code: "DISPLAY_NAME_EMPTY",
    };
  }

  const displayName = rawName.trim();
  if (displayName.length === 0) {
    return {
      ok: false,
      error: "Display name cannot be empty",
      code: "DISPLAY_NAME_EMPTY",
    };
  }

  if (displayName.length > MAX_DISPLAY_NAME_LENGTH) {
    return {
      ok: false,
      error: `Display name must be ${MAX_DISPLAY_NAME_LENGTH} characters or fewer`,
      code: "DISPLAY_NAME_TOO_LONG",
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
      return c.json(
        parsed.code
          ? { error: parsed.error, code: parsed.code }
          : { error: parsed.error },
        400,
      );
    }

    const { displayName } = parsed;
    const id = crypto.randomUUID();
    const createdAt = Math.floor(now().getTime() / 1000);

    await c.env.DB.prepare(
      "INSERT INTO players (id, display_name, created_at) VALUES (?1, ?2, ?3)",
    )
      .bind(id, displayName, createdAt)
      .run();

    const response: PlayerResponse = { id, displayName, createdAt };
    return c.json(response, 201);
  });

  route.get("/:id", async (c) => {
    const id = c.req.param("id");
    const row = await c.env.DB.prepare(
      "SELECT id, display_name, created_at FROM players WHERE id = ?1",
    )
      .bind(id)
      .first<PlayerRow>();

    if (!row) {
      return c.json(
        { error: "Player not found", code: "PLAYER_NOT_FOUND" },
        404,
      );
    }

    return c.json(toPlayerResponse(row));
  });

  route.patch("/:id", async (c) => {
    const parsed = await parseDisplayNameBody(c.req);
    if (!parsed.ok) {
      return c.json(
        parsed.code
          ? { error: parsed.error, code: parsed.code }
          : { error: parsed.error },
        400,
      );
    }

    const id = c.req.param("id");
    const changedAt = Math.floor(now().getTime() / 1000);
    const [insertResult, updateResult] = await c.env.DB.batch([
      c.env.DB.prepare(
        `INSERT INTO player_name_history (player_id, old_name, new_name, changed_at)
         SELECT id, display_name, ?2, ?3
         FROM players
         WHERE id = ?1 AND display_name != ?2
         RETURNING old_name`,
      ).bind(id, parsed.displayName, changedAt),
      c.env.DB.prepare(
        `UPDATE players
         SET display_name = ?2
         WHERE id = ?1
         RETURNING id, display_name, created_at`,
      ).bind(id, parsed.displayName),
    ]);

    const updatedRow = (updateResult?.results as PlayerRow[] | undefined)?.[0];
    if (!updatedRow) {
      return c.json(
        { error: "Player not found", code: "PLAYER_NOT_FOUND" },
        404,
      );
    }

    const insertedRow = (
      insertResult?.results as Array<{ old_name: string }> | undefined
    )?.[0];
    if (insertedRow) {
      logInfo("player_display_name_changed", {
        playerId: id,
        oldName: insertedRow.old_name,
        newName: updatedRow.display_name,
        changedAt,
      });
    }

    return c.json(toPlayerResponse(updatedRow));
  });

  return route;
}
