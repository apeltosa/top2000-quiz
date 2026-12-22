/// <reference types="@cloudflare/vitest-plugin/types" />

declare namespace Cloudflare {
  interface Env {
    DB: D1Database;
    AI: Ai;
    ASSETS: Fetcher;
    NPO_LIVE_FEED_URL: string;
    TEST_MIGRATIONS: Array<{ name: string; queries: string[] }>;
  }
}

declare module "*.sql?raw" {
  const content: string;
  export default content;
}
