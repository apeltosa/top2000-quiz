import { Hono } from "hono";
import { MAX_PLAYER_ID_LENGTH } from "../../shared/constants.ts";
import type { AppBindings, AppDeps } from "../types.ts";
import { buildMockWrapupData, computeWrapupData } from "../services/wrapup.ts";
import { parseDemoParam, parseLangParam } from "../utils/params.ts";

const PREVIEW_TOKEN_HEADER = "X-Wrapup-Preview-Token";

async function sha256Bytes(value: string): Promise<Uint8Array> {
  const encoded = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", encoded);
  return new Uint8Array(digest);
}

async function isValidPreviewToken(
  provided: string | undefined,
  expected: string | undefined,
): Promise<boolean> {
  const cleanProvided = provided?.trim() ?? "";
  const cleanExpected = expected?.trim() ?? "";
  if (cleanProvided.length === 0 || cleanExpected.length === 0) {
    return false;
  }

  const [providedHash, expectedHash] = await Promise.all([
    sha256Bytes(cleanProvided),
    sha256Bytes(cleanExpected),
  ]);

  let diff = 0;
  for (let i = 0; i < expectedHash.length; i += 1) {
    diff |= (providedHash[i] ?? 0) ^ (expectedHash[i] ?? 0);
  }
  return diff === 0;
}

export function createWrapupRoute(deps: AppDeps = {}) {
  const now = deps.now ?? (() => new Date());
  const route = new Hono<{ Bindings: AppBindings }>();

  route.get("/", async (c) => {
    c.header("Cache-Control", "no-store");

    const parsedLang = parseLangParam(c.req.query("lang"));
    if (!parsedLang.ok) {
      return c.json({ error: parsedLang.error }, 400);
    }

    // Always use real server clock; never trust ?at= for wrap-up access control.
    const realNowSec = Math.floor(now().getTime() / 1000);
    const bounds = await c.env.DB.prepare(
      `SELECT
         (SELECT slot_start_utc FROM songs ORDER BY slot_start_utc ASC LIMIT 1) AS start_utc,
         (SELECT slot_end_utc FROM songs ORDER BY slot_start_utc DESC LIMIT 1) AS end_utc`,
    ).first<{ start_utc: number | null; end_utc: number | null }>();
    const broadcastStartUtc = bounds?.start_utc ?? null;
    const broadcastEndUtc = bounds?.end_utc ?? null;
    const isBroadcastOver =
      broadcastEndUtc !== null && realNowSec >= broadcastEndUtc;

    const previewAuthorized = await isValidPreviewToken(
      c.req.header(PREVIEW_TOKEN_HEADER),
      c.env.WRAPUP_PREVIEW_TOKEN,
    );

    if (!isBroadcastOver && !previewAuthorized) {
      return c.json(
        {
          error: "Wrap-up is not available yet",
          code: "WRAPUP_NOT_AVAILABLE",
        },
        403,
      );
    }

    const rawPlayerId = c.req.query("playerId");
    const trimmedPlayerId = rawPlayerId?.trim() ?? "";
    const playerId =
      trimmedPlayerId.length > 0 && trimmedPlayerId.length <= MAX_PLAYER_ID_LENGTH
        ? trimmedPlayerId
        : null;

    let isDemo = false;
    if (previewAuthorized) {
      if (c.req.query("mock") === "1") {
        return c.json(
          buildMockWrapupData({
            lang: parsedLang.lang,
            generatedAtUtc: realNowSec,
            broadcastStartUtc,
            broadcastEndUtc,
          }),
        );
      }

      const parsedDemo = parseDemoParam(c.req.query("demo"));
      if (!parsedDemo.ok) {
        return c.json({ error: parsedDemo.error }, 400);
      }
      isDemo = parsedDemo.isDemo;
    }

    const wrapup = await computeWrapupData({
      db: c.env.DB,
      isDemo,
      lang: parsedLang.lang,
      isPreview: previewAuthorized,
      generatedAtUtc: realNowSec,
      broadcastStartUtc,
      broadcastEndUtc,
      playerId,
    });

    return c.json(wrapup);
  });

  return route;
}
