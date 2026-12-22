export interface AppBindings {
  DB: D1Database;
  AI: Ai;
  ASSETS: Fetcher;
  NPO_LIVE_FEED_URL: string;
}

export interface AppDeps {
  now?: () => Date;
  fetchLiveFeed?: typeof fetch;
}
