import { beforeEach, describe, expect, it } from "vitest";
import { createExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import type { PlayerResponse } from "../src/shared/types.ts";
import { createApp } from "../src/worker/app.ts";
import { applyTestMigrations } from "./helpers/test-db.ts";

const FIXED_NOW = new Date("2026-12-22T12:34:56Z");
const FIXED_NOW_SEC = Math.floor(FIXED_NOW.getTime() / 1000);
const UUID_V4_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function postJson(path: string, body: unknown): RequestInit {
  return {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  };
}

function patchJson(body: unknown): RequestInit {
  return {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  };
}

describe("Players API (/api/players)", () => {
  beforeEach(async () => {
    await applyTestMigrations(env.DB);
  });

  it("creates a player with trimmed display name and retrieves it via GET", async () => {
    const app = createApp({ now: () => FIXED_NOW });

    const createRes = await app.request(
      "/api/players",
      postJson("/api/players", { displayName: "  Freddie  " }),
      env,
      createExecutionContext(),
    );
    expect(createRes.status).toBe(201);

    const created = (await createRes.json()) as PlayerResponse;
    expect(created.id).toMatch(UUID_V4_RE);
    expect(created.displayName).toBe("Freddie");
    expect(created.createdAt).toBe(FIXED_NOW_SEC);

    const getRes = await app.request(
      `/api/players/${created.id}`,
      undefined,
      env,
      createExecutionContext(),
    );
    expect(getRes.status).toBe(200);
    const fetched = (await getRes.json()) as PlayerResponse;
    expect(fetched).toEqual(created);
  });

  it("rejects empty, whitespace-only, >40-char, non-string display names and malformed JSON on POST", async () => {
    const app = createApp({ now: () => FIXED_NOW });

    const invalidBodies: unknown[] = [
      { displayName: "" },
      { displayName: "   \t\n  " },
      { displayName: "a".repeat(41) },
      { displayName: 123 },
      {},
      null,
    ];

    for (const payload of invalidBodies) {
      const res = await app.request(
        "/api/players",
        postJson("/api/players", payload),
        env,
        createExecutionContext(),
      );
      expect(res.status).toBe(400);
      const body = (await res.json()) as { error: string };
      expect(body.error.length).toBeGreaterThan(0);
    }

    const malformedRes = await app.request(
      "/api/players",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{not valid json",
      },
      env,
      createExecutionContext(),
    );
    expect(malformedRes.status).toBe(400);
    const malformedBody = (await malformedRes.json()) as { error: string };
    expect(malformedBody.error).toMatch(/json/i);

    // Exactly 40 chars after trimming is allowed
    const maxLenRes = await app.request(
      "/api/players",
      postJson("/api/players", { displayName: `  ${"x".repeat(40)}  ` }),
      env,
      createExecutionContext(),
    );
    expect(maxLenRes.status).toBe(201);
    const maxLenPlayer = (await maxLenRes.json()) as PlayerResponse;
    expect(maxLenPlayer.displayName).toBe("x".repeat(40));
  });

  it("returns 404 JSON error when fetching an unknown player id", async () => {
    const app = createApp({ now: () => FIXED_NOW });
    const res = await app.request(
      "/api/players/00000000-0000-4000-8000-000000000000",
      undefined,
      env,
      createExecutionContext(),
    );
    expect(res.status).toBe(404);
    const body = (await res.json()) as { error: string };
    expect(body.error).toMatch(/not found/i);
  });

  it("updates a player display name via PATCH and preserves id and createdAt", async () => {
    const app = createApp({ now: () => FIXED_NOW });

    const createRes = await app.request(
      "/api/players",
      postJson("/api/players", { displayName: "Mercury" }),
      env,
      createExecutionContext(),
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as PlayerResponse;

    const patchRes = await app.request(
      `/api/players/${created.id}`,
      patchJson({ displayName: "  Brian May  " }),
      env,
      createExecutionContext(),
    );
    expect(patchRes.status).toBe(200);
    const updated = (await patchRes.json()) as PlayerResponse;
    expect(updated).toEqual({
      id: created.id,
      displayName: "Brian May",
      createdAt: created.createdAt,
    });

    const getRes = await app.request(
      `/api/players/${created.id}`,
      undefined,
      env,
      createExecutionContext(),
    );
    expect(getRes.status).toBe(200);
    expect((await getRes.json()) as PlayerResponse).toEqual(updated);
  });

  it("returns 400 for invalid display names and 404 for unknown player on PATCH", async () => {
    const app = createApp({ now: () => FIXED_NOW });

    const createRes = await app.request(
      "/api/players",
      postJson("/api/players", { displayName: "Roger" }),
      env,
      createExecutionContext(),
    );
    const created = (await createRes.json()) as PlayerResponse;

    const emptyRes = await app.request(
      `/api/players/${created.id}`,
      patchJson({ displayName: "   " }),
      env,
      createExecutionContext(),
    );
    expect(emptyRes.status).toBe(400);

    const tooLongRes = await app.request(
      `/api/players/${created.id}`,
      patchJson({ displayName: "z".repeat(41) }),
      env,
      createExecutionContext(),
    );
    expect(tooLongRes.status).toBe(400);

    const malformedRes = await app.request(
      `/api/players/${created.id}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: "{bad",
      },
      env,
      createExecutionContext(),
    );
    expect(malformedRes.status).toBe(400);

    const unknownRes = await app.request(
      "/api/players/00000000-0000-4000-8000-000000000000",
      patchJson({ displayName: "Valid Name" }),
      env,
      createExecutionContext(),
    );
    expect(unknownRes.status).toBe(404);
    const body = (await unknownRes.json()) as { error: string };
    expect(body.error).toMatch(/not found/i);

    // Original player name must remain unchanged after failed PATCH attempts
    const getRes = await app.request(
      `/api/players/${created.id}`,
      undefined,
      env,
      createExecutionContext(),
    );
    expect((await getRes.json()) as PlayerResponse).toEqual(created);

    const history = await env.DB.prepare(
      `SELECT player_id, old_name, new_name, changed_at
       FROM player_name_history
       WHERE player_id = ?1`,
    )
      .bind(created.id)
      .all();
    expect(history.results).toEqual([]);
  });

  it("records sequential display name changes in player_name_history and skips no-op saves", async () => {
    let currentNow = new Date("2026-12-22T12:34:56Z");
    const app = createApp({ now: () => currentNow });

    const createRes = await app.request(
      "/api/players",
      postJson("/api/players", { displayName: "John" }),
      env,
      createExecutionContext(),
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as PlayerResponse;

    currentNow = new Date("2026-12-22T13:00:00Z");
    const firstRenameRes = await app.request(
      `/api/players/${created.id}`,
      patchJson({ displayName: "  Johnny  " }),
      env,
      createExecutionContext(),
    );
    expect(firstRenameRes.status).toBe(200);

    // Same name (after trim) must not create a history row
    currentNow = new Date("2026-12-22T13:05:00Z");
    const noopRes = await app.request(
      `/api/players/${created.id}`,
      patchJson({ displayName: "  Johnny  " }),
      env,
      createExecutionContext(),
    );
    expect(noopRes.status).toBe(200);

    currentNow = new Date("2026-12-22T14:10:00Z");
    const secondRenameRes = await app.request(
      `/api/players/${created.id}`,
      patchJson({ displayName: "John Deacon" }),
      env,
      createExecutionContext(),
    );
    expect(secondRenameRes.status).toBe(200);

    const history = await env.DB.prepare(
      `SELECT player_id, old_name, new_name, changed_at
       FROM player_name_history
       WHERE player_id = ?1
       ORDER BY changed_at ASC, id ASC`,
    )
      .bind(created.id)
      .all<{
        player_id: string;
        old_name: string;
        new_name: string;
        changed_at: number;
      }>();

    expect(history.results).toEqual([
      {
        player_id: created.id,
        old_name: "John",
        new_name: "Johnny",
        changed_at: Math.floor(Date.parse("2026-12-22T13:00:00Z") / 1000),
      },
      {
        player_id: created.id,
        old_name: "Johnny",
        new_name: "John Deacon",
        changed_at: Math.floor(Date.parse("2026-12-22T14:10:00Z") / 1000),
      },
    ]);
  });
});
