import { Hono } from "hono";
import type { AppBindings, AppDeps } from "./types.ts";
import { createAnswersRoute } from "./routes/answers.ts";
import { createCurrentRoute } from "./routes/current.ts";
import { createLeaderboardRoute } from "./routes/leaderboard.ts";
import { createPlayersRoute } from "./routes/players.ts";
import { createWrapupRoute } from "./routes/wrapup.ts";
import { errorMessage, logError } from "./utils/log.ts";

export function createApp(deps: AppDeps = {}) {
  const app = new Hono<{ Bindings: AppBindings }>();

  app.onError((err, c) => {
    logError("worker_unhandled_error", {
      method: c.req.method,
      path: c.req.path,
      error: errorMessage(err),
    });
    return c.json({ error: "Internal server error" }, 500);
  });

  app.route("/api/answers", createAnswersRoute(deps));
  app.route("/api/current", createCurrentRoute(deps));
  app.route("/api/leaderboard", createLeaderboardRoute());
  app.route("/api/players", createPlayersRoute(deps));
  app.route("/api/wrapup", createWrapupRoute(deps));

  app.all("/api/*", (c) => {
    return c.json({ error: "Not found" }, 404);
  });

  return app;
}
