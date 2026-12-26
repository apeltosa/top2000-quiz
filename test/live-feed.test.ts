import { beforeEach, describe, expect, it, vi } from "vitest";
import { createExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { buildSchedule } from "../src/shared/schedule-builder.ts";
import { LIVE_STICKY_MAX_AGE_SEC } from "../src/shared/constants.ts";
import type {
  CurrentSongResponse,
  PlayerResponse,
  RawCsvSong,
  SubmitAnswerResponse,
} from "../src/shared/types.ts";
import { createApp } from "../src/worker/app.ts";
import { applyTestMigrations, seedSongs } from "./helpers/test-db.ts";

const FIXTURE_SONGS: RawCsvSong[] = [
  {
    rank: 2000,
    artist: "The Doors",
    title: "Touch Me",
    year: 1969,
    dateCet: "2026-12-25",
    timeSlotCet: "00:00-01:00",
    dateEet: "2026-12-25",
    timeSlotEet: "01:00-02:00",
    difficulty: "Medium",
    question:
      'Which orchestral instrument plays the prominent solo in The Doors\' "Touch Me"?',
    answer: "Saxophone (played by Curtis Amy)",
  },
  {
    rank: 1999,
    artist: "Gilbert Bécaud",
    title: "Nathalie",
    year: 1964,
    dateCet: "2026-12-25",
    timeSlotCet: "00:00-01:00",
    dateEet: "2026-12-25",
    timeSlotEet: "01:00-02:00",
    difficulty: "Easy",
    question:
      'In which Russian city does the story of Gilbert Bécaud\'s "Nathalie" take place?',
    answer: "Moscow (Red Square)",
  },
  {
    rank: 1998,
    artist: "BLØF",
    title: "Zaterdag",
    year: 2002,
    dateCet: "2026-12-25",
    timeSlotCet: "01:00-02:00",
    dateEet: "2026-12-25",
    timeSlotEet: "02:00-03:00",
    difficulty: "Easy",
    question: "Which Dutch province is BLØF from?",
    answer: "Zeeland",
  },
  {
    rank: 1997,
    artist: "BLØF & Geike Arnaert",
    title: "Zoutelande",
    year: 2017,
    dateCet: "2026-12-25",
    timeSlotCet: "01:00-02:00",
    dateEet: "2026-12-25",
    timeSlotEet: "02:00-03:00",
    difficulty: "Easy",
    question: "Which German song is Zoutelande adapted from?",
    answer: "Frankfurt Oder",
  },
  {
    rank: 1996,
    artist: "Blue Öyster Cult",
    title: "Don’t Fear The Reaper (Albumversie)",
    year: 1976,
    dateCet: "2026-12-25",
    timeSlotCet: "01:00-02:00",
    dateEet: "2026-12-25",
    timeSlotEet: "02:00-03:00",
    difficulty: "Medium",
    question: "Which percussion instrument is famously featured in this track?",
    answer: "More cowbell",
  },
  {
    rank: 1995,
    artist: "Smashing Pumpkins",
    title: "Disarm",
    year: 1994,
    dateCet: "2026-12-25",
    timeSlotCet: "02:00-03:00",
    dateEet: "2026-12-25",
    timeSlotEet: "03:00-04:00",
    difficulty: "Medium",
    question: "On which album does Disarm appear?",
    answer: "Siamese Dream",
  },
  {
    rank: 1994,
    artist: "Queen",
    title: "Bohemian Rhapsody",
    year: 1975,
    dateCet: "2026-12-25",
    timeSlotCet: "03:00-04:00",
    dateEet: "2026-12-25",
    timeSlotEet: "04:00-05:00",
    difficulty: "Easy",
    question: "On which 1975 Queen album does Bohemian Rhapsody appear?",
    answer: "A Night at the Opera",
  },
];

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

async function getCurrent(app: ReturnType<typeof createApp>) {
  return app.request("/api/current", undefined, env, createExecutionContext());
}

describe("NPO Radio 2 live feed integration", () => {
  beforeEach(async () => {
    await applyTestMigrations(env.DB);
    await env.DB.prepare("DELETE FROM live_cache").run();
    await seedSongs(buildSchedule(FIXTURE_SONGS), env.DB);
  });

  it("matches the active track from the real NPO { data: [...] } payload using naive CET timestamps, preferring newest on overlap, and never leaks officialAnswer", async () => {
    // UTC 2026-12-25T01:05:17Z == CET 2026-12-25T02:05:17+01:00
    const fetchLiveFeed = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        data: [
          {
            artist: "Smashing Pumpkins",
            title: "Disarm",
            startdatetime: "2026-12-25T02:05:15",
            enddatetime: "2026-12-25T02:08:32",
            image_url_200x200: "https://cdn.example.com/disarm-200.jpg",
            image_url_400x400: "https://cdn.example.com/disarm-400.jpg",
          },
          {
            artist: "BLØF",
            title: "Zaterdag",
            startdatetime: "2026-12-25T02:00:30",
            enddatetime: "2026-12-25T02:05:20",
            image_url_200x200: "https://cdn.example.com/zaterdag-200.jpg",
            image_url_400x400: "https://cdn.example.com/zaterdag-400.jpg",
          },
        ],
        message: "OK",
        messages: [],
        success: true,
      }),
    );

    const app = createApp({
      now: () => new Date("2026-12-25T01:05:17Z"),
      fetchLiveFeed,
    });

    const res = await getCurrent(app);
    expect(res.status).toBe(200);
    expect(fetchLiveFeed).toHaveBeenCalledTimes(1);

    const [calledUrl, calledInit] = fetchLiveFeed.mock.calls[0]!;
    expect(String(calledUrl)).toBe(env.NPO_LIVE_FEED_URL);
    expect(calledInit?.signal).toBeInstanceOf(AbortSignal);

    const body = (await res.json()) as CurrentSongResponse;
    expect(body.status).toBe("playing");
    expect(body.source).toBe("live");
    expect(body.song?.rank).toBe(1995);
    expect(body.song?.artist).toBe("Smashing Pumpkins");
    expect(body.song?.title).toBe("Disarm");
    expect(body.song?.officialAnswer).toBeUndefined();
    expect("officialAnswer" in (body.song ?? {})).toBe(false);
    expect(JSON.stringify(body)).not.toContain("Siamese Dream");
    expect(body.liveMeta).toMatchObject({
      rawArtist: "Smashing Pumpkins",
      rawTitle: "Disarm",
      status: "matched",
      imageUrl: "https://cdn.example.com/disarm-400.jpg",
    });
  });

  it("caches live feed results in D1 live_cache for 15 seconds and re-fetches after TTL expiry", async () => {
    let currentMs = Date.parse("2026-12-25T00:01:00Z");
    const fetchLiveFeed = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse({
          data: [
            {
              artist: "Bløf",
              title: "Zaterdag",
              startdatetime: "2026-12-25T01:00:30",
              enddatetime: "2026-12-25T01:04:30",
            },
          ],
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          data: [
            {
              artist: "Blue Öyster Cult",
              title: "Don't Fear The Reaper",
              startdatetime: "2026-12-25T01:01:00",
              enddatetime: "2026-12-25T01:05:30",
            },
          ],
        }),
      );

    const app = createApp({
      now: () => new Date(currentMs),
      fetchLiveFeed,
    });

    const first = (await (await getCurrent(app)).json()) as CurrentSongResponse;
    expect(first.source).toBe("live");
    expect(first.song?.rank).toBe(1998);
    expect(fetchLiveFeed).toHaveBeenCalledTimes(1);

    // Within 15s TTL (t + 14s) -> served from D1 live_cache
    currentMs += 14_000;
    const second = (await (await getCurrent(app)).json()) as CurrentSongResponse;
    expect(second.source).toBe("live");
    expect(second.song?.rank).toBe(1998);
    expect(fetchLiveFeed).toHaveBeenCalledTimes(1);

    // At TTL expiry (t + 15s) -> fetches upstream again
    currentMs += 1_000;
    const third = (await (await getCurrent(app)).json()) as CurrentSongResponse;
    expect(third.source).toBe("live");
    expect(third.song?.rank).toBe(1996);
    expect(fetchLiveFeed).toHaveBeenCalledTimes(2);
  });

  it("fuzzy-matches ø/Ø, diacritics, curly quotes, leading articles, collaborations, and parenthetical title suffixes", async () => {
    const cases: Array<{ artist: string; title: string; expectedRank: number }> = [
      { artist: "Bløf", title: "Zaterdag", expectedRank: 1998 },
      { artist: "Bløf", title: "Zoutelande", expectedRank: 1997 },
      {
        artist: "Blue Oyster Cult",
        title: "Dont Fear The Reaper",
        expectedRank: 1996,
      },
      { artist: "Gilbert Becaud", title: "Nathalie", expectedRank: 1999 },
      { artist: "Doors", title: "Touch Me", expectedRank: 2000 },
    ];

    for (const testCase of cases) {
      await env.DB.prepare("DELETE FROM live_cache").run();
      const fetchLiveFeed = vi.fn<typeof fetch>().mockResolvedValue(
        jsonResponse({
          artist: testCase.artist,
          title: testCase.title,
        }),
      );

      const app = createApp({
        now: () => new Date("2026-12-25T00:01:00Z"),
        fetchLiveFeed,
      });

      const body = (await (await getCurrent(app)).json()) as CurrentSongResponse;
      expect(body.source, `${testCase.artist} - ${testCase.title}`).toBe("live");
      expect(body.song?.rank, `${testCase.artist} - ${testCase.title}`).toBe(
        testCase.expectedRank,
      );
      expect("officialAnswer" in (body.song ?? {})).toBe(false);
    }
  });

  it("matches songs in adjacent ±1 CET hourly slots and rejects ±2 slot songs", async () => {
    // At 2026-12-25T00:06:00Z (01:06 CET), current slot is 01:00-02:00 CET.
    // -1 slot: 00:00-01:00 (#2000 The Doors)
    // +1 slot: 02:00-03:00 (#1995 Smashing Pumpkins)
    // +2 slot: 03:00-04:00 (#1994 Queen) -> must NOT match
    const prevApp = createApp({
      now: () => new Date("2026-12-25T00:06:00Z"),
      fetchLiveFeed: vi
        .fn<typeof fetch>()
        .mockResolvedValue(jsonResponse({ artist: "The Doors", title: "Touch Me" })),
    });
    const prevBody = (await (await getCurrent(prevApp)).json()) as CurrentSongResponse;
    expect(prevBody.source).toBe("live");
    expect(prevBody.song?.rank).toBe(2000);
    // Live track from previous slot should not leave nextEventUtc stuck in the past
    expect(prevBody.nextEventUtc).toBeGreaterThan(prevBody.serverTimeUtc);

    await env.DB.prepare("DELETE FROM live_cache").run();
    const nextApp = createApp({
      now: () => new Date("2026-12-25T00:06:00Z"),
      fetchLiveFeed: vi.fn<typeof fetch>().mockResolvedValue(
        jsonResponse({
          nowPlaying: { artist: "Smashing Pumpkins", title: "Disarm" },
        }),
      ),
    });
    const nextBody = (await (await getCurrent(nextApp)).json()) as CurrentSongResponse;
    expect(nextBody.source).toBe("live");
    expect(nextBody.song?.rank).toBe(1995);

    await env.DB.prepare("DELETE FROM live_cache").run();
    const tooFarApp = createApp({
      now: () => new Date("2026-12-25T00:06:00Z"),
      fetchLiveFeed: vi
        .fn<typeof fetch>()
        .mockResolvedValue(
          jsonResponse({ artist: "Queen", title: "Bohemian Rhapsody" }),
        ),
    });
    const tooFarBody = (await (await getCurrent(tooFarApp)).json()) as CurrentSongResponse;
    expect(tooFarBody.source).toBe("schedule");
    expect(tooFarBody.song?.rank).toBe(1998);
  });

  it("rejects hours-old tracks in NPO payload and falls back to schedule", async () => {
    const fetchLiveFeed = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        data: [
          {
            artist: "The Doors",
            title: "Touch Me",
            startdatetime: "2026-12-24T21:00:00",
            enddatetime: "2026-12-24T21:04:00",
          },
        ],
      }),
    );

    const app = createApp({
      now: () => new Date("2026-12-25T00:06:00Z"),
      fetchLiveFeed,
    });

    const body = (await (await getCurrent(app)).json()) as CurrentSongResponse;
    expect(body.status).toBe("playing");
    expect(body.source).toBe("schedule");
    expect(body.song?.rank).toBe(1998);
    expect(body.liveMeta).toBeUndefined();
  });

  it("falls back to schedule on non-TOP-2000 items (news/ads) and caches the miss for 15s", async () => {
    let currentMs = Date.parse("2026-12-25T00:06:00Z");
    const fetchLiveFeed = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        data: [
          {
            artist: "NOS Journaal",
            title: "Nieuws van 01:00",
            startdatetime: "2026-12-25T01:05:30",
            enddatetime: "2026-12-25T01:08:00",
          },
        ],
      }),
    );

    const app = createApp({
      now: () => new Date(currentMs),
      fetchLiveFeed,
    });

    const first = (await (await getCurrent(app)).json()) as CurrentSongResponse;
    expect(first.status).toBe("playing");
    expect(first.source).toBe("schedule");
    expect(first.song?.rank).toBe(1998);
    expect(first.liveMeta).toBeUndefined();

    currentMs += 10_000;
    const second = (await (await getCurrent(app)).json()) as CurrentSongResponse;
    expect(second.source).toBe("schedule");
    expect(fetchLiveFeed).toHaveBeenCalledTimes(1);
  });

  it("falls back transparently to schedule on HTTP errors, timeouts, and invalid JSON", async () => {
    const errorFetchers: Array<() => Promise<Response>> = [
      async () => new Response("Service Unavailable", { status: 503 }),
      async () => {
        throw new DOMException("The operation timed out.", "TimeoutError");
      },
      async () =>
        new Response("{not valid json", {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    ];

    for (const impl of errorFetchers) {
      await env.DB.prepare("DELETE FROM live_cache").run();
      const fetchLiveFeed = vi.fn<typeof fetch>().mockImplementation(impl);
      const app = createApp({
        now: () => new Date("2026-12-25T00:06:00Z"),
        fetchLiveFeed,
      });

      const res = await getCurrent(app);
      expect(res.status).toBe(200);
      const body = (await res.json()) as CurrentSongResponse;
      expect(body.status).toBe("playing");
      expect(body.source).toBe("schedule");
      expect(body.song?.rank).toBe(1998);
      expect(fetchLiveFeed).toHaveBeenCalledTimes(1);
    }
  });

  it("skips the live feed outside the broadcast window and on explicit ?at= queries", async () => {
    const fetchLiveFeed = vi.fn<typeof fetch>();

    const preApp = createApp({
      now: () => new Date("2026-12-22T12:00:00Z"),
      fetchLiveFeed,
    });
    const preBody = (await (await getCurrent(preApp)).json()) as CurrentSongResponse;
    expect(preBody.status).toBe("pre_broadcast");
    expect(preBody.source).toBe("schedule");

    const postApp = createApp({
      now: () => new Date("2027-01-02T12:00:00Z"),
      fetchLiveFeed,
    });
    const postBody = (await (await getCurrent(postApp)).json()) as CurrentSongResponse;
    expect(postBody.status).toBe("post_broadcast");
    expect(postBody.source).toBe("schedule");

    const explicitAtRes = await preApp.request(
      "/api/current?at=2026-12-25T00:06:00Z",
      undefined,
      env,
      createExecutionContext(),
    );
    const explicitAtBody = (await explicitAtRes.json()) as CurrentSongResponse;
    expect(explicitAtBody.status).toBe("playing");
    expect(explicitAtBody.source).toBe("schedule");

    expect(fetchLiveFeed).not.toHaveBeenCalled();
  });

  it("matches +1 adjacent slot and rejects +2 slot at exact top-of-hour 00:00:00Z", async () => {
    // At exact 2026-12-25T00:00:00Z (01:00:00 CET):
    // current slot is 01:00-02:00 CET (00:00Z-01:00Z)
    // +1 slot: #1995 (02:00-03:00 CET, slot_start_utc === 01:00:00Z) -> must MATCH
    // +2 slot: #1994 (03:00-04:00 CET, slot_start_utc === 02:00:00Z) -> must NOT match
    const plusOneApp = createApp({
      now: () => new Date("2026-12-25T00:00:00Z"),
      fetchLiveFeed: vi
        .fn<typeof fetch>()
        .mockResolvedValue(
          jsonResponse({ artist: "Smashing Pumpkins", title: "Disarm" }),
        ),
    });
    const plusOneBody = (await (
      await getCurrent(plusOneApp)
    ).json()) as CurrentSongResponse;
    expect(plusOneBody.source).toBe("live");
    expect(plusOneBody.song?.rank).toBe(1995);

    await env.DB.prepare("DELETE FROM live_cache").run();
    const plusTwoApp = createApp({
      now: () => new Date("2026-12-25T00:00:00Z"),
      fetchLiveFeed: vi
        .fn<typeof fetch>()
        .mockResolvedValue(
          jsonResponse({ artist: "Queen", title: "Bohemian Rhapsody" }),
        ),
    });
    const plusTwoBody = (await (
      await getCurrent(plusTwoApp)
    ).json()) as CurrentSongResponse;
    expect(plusTwoBody.source).toBe("schedule");
    expect(plusTwoBody.status).toBe("intermission");
    expect(plusTwoBody.song).toBeNull();
    expect(plusTwoBody.upcomingSong?.rank).toBe(1998);
  });

  it("matches minor typos in live feed artist and title via edit-distance fallback", async () => {
    const fetchLiveFeed = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        artist: "Blue Osyter Cult",
        title: "Dont Fear The Reapr",
      }),
    );

    const app = createApp({
      now: () => new Date("2026-12-25T00:01:00Z"),
      fetchLiveFeed,
    });

    const body = (await (await getCurrent(app)).json()) as CurrentSongResponse;
    expect(body.source).toBe("live");
    expect(body.song?.rank).toBe(1996);
  });

  it("rejects oversized live feed responses (>512 KB) and falls back cleanly to schedule", async () => {
    const hugeBody = JSON.stringify({
      padding: "x".repeat(600 * 1024),
      artist: "BLØF",
      title: "Zaterdag",
    });

    const fetchWithHeader = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(hugeBody, {
        status: 200,
        headers: {
          "content-type": "application/json",
          "content-length": String(hugeBody.length),
        },
      }),
    );

    const app1 = createApp({
      now: () => new Date("2026-12-25T00:06:00Z"),
      fetchLiveFeed: fetchWithHeader,
    });
    const body1 = (await (await getCurrent(app1)).json()) as CurrentSongResponse;
    expect(body1.source).toBe("schedule");
    expect(body1.song?.rank).toBe(1998);

    await env.DB.prepare("DELETE FROM live_cache").run();
    const encoded = new TextEncoder().encode(hugeBody);
    const streamed = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoded);
        controller.close();
      },
    });
    const fetchWithoutHeader = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(streamed, {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    const app2 = createApp({
      now: () => new Date("2026-12-25T00:06:00Z"),
      fetchLiveFeed: fetchWithoutHeader,
    });
    const body2 = (await (await getCurrent(app2)).json()) as CurrentSongResponse;
    expect(body2.source).toBe("schedule");
    expect(body2.song?.rank).toBe(1998);
  });

  it("strips leading #<rank> prefixes from NPO countdown titles while preserving rawTitle", async () => {
    const cases: Array<{
      artist: string;
      title: string;
      startdatetime: string;
      enddatetime: string;
      nowIso: string;
      expectedRank: number;
    }> = [
      {
        artist: "The Doors",
        title: "#2000: Touch Me",
        startdatetime: "2026-12-25T00:01:18",
        enddatetime: "2026-12-25T00:04:28",
        nowIso: "2026-12-24T23:02:00Z",
        expectedRank: 2000,
      },
      {
        artist: "Gilbert Becaud",
        title: "#1999: Nathalie",
        startdatetime: "2026-12-25T00:05:15",
        enddatetime: "2026-12-25T00:09:16",
        nowIso: "2026-12-24T23:06:00Z",
        expectedRank: 1999,
      },
      {
        artist: "Blue Oyster Cult",
        title: "#1996: Don't Fear The Reaper",
        startdatetime: "2026-12-25T00:10:00",
        enddatetime: "2026-12-25T00:15:00",
        nowIso: "2026-12-24T23:11:00Z",
        expectedRank: 1996,
      },
    ];

    for (const testCase of cases) {
      await env.DB.prepare("DELETE FROM live_cache").run();
      const fetchLiveFeed = vi.fn<typeof fetch>().mockResolvedValue(
        jsonResponse({
          data: [
            {
              artist: testCase.artist,
              title: testCase.title,
              startdatetime: testCase.startdatetime,
              enddatetime: testCase.enddatetime,
            },
          ],
          success: true,
        }),
      );

      const app = createApp({
        now: () => new Date(testCase.nowIso),
        fetchLiveFeed,
      });

      const body = (await (await getCurrent(app)).json()) as CurrentSongResponse;
      expect(body.source, `${testCase.artist} - ${testCase.title}`).toBe("live");
      expect(body.song?.rank, `${testCase.artist} - ${testCase.title}`).toBe(
        testCase.expectedRank,
      );
      expect(body.liveMeta?.rawTitle).toBe(testCase.title);
    }
  });

  it("does not falsely match non-Top-2000 #<rank> countdown tracks", async () => {
    const fetchLiveFeed = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        data: [
          {
            artist: "Youp Van 'T Hek",
            title: "#1: Flappie",
            startdatetime: "2026-12-25T00:05:30",
            enddatetime: "2026-12-25T00:09:00",
          },
        ],
        success: true,
      }),
    );

    const app = createApp({
      now: () => new Date("2026-12-24T23:06:00Z"),
      fetchLiveFeed,
    });

    const body = (await (await getCurrent(app)).json()) as CurrentSongResponse;
    expect(body.status).toBe("playing");
    expect(body.source).toBe("schedule");
    expect(body.song?.rank).toBe(2000);
    expect(body.liveMeta).toBeUndefined();
  });

  it("does not match a #<rank> prefix when neither artist nor title corroborates the candidate song", async () => {
    const fetchLiveFeed = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        data: [
          {
            artist: "Youp Van 'T Hek",
            title: "#2000: Flappie",
            startdatetime: "2026-12-25T00:05:30",
            enddatetime: "2026-12-25T00:09:00",
          },
        ],
        success: true,
      }),
    );

    const app = createApp({
      now: () => new Date("2026-12-24T23:06:00Z"),
      fetchLiveFeed,
    });

    const body = (await (await getCurrent(app)).json()) as CurrentSongResponse;
    expect(body.status).toBe("playing");
    expect(body.source).toBe("schedule");
    expect(body.song?.rank).toBe(2000);
    expect(body.liveMeta).toBeUndefined();
  });

  it("matches inverted 'Last, First' artist names standalone and in collaborations", async () => {
    const cases: Array<{ artist: string; title: string; expectedRank: number }> = [
      { artist: "Becaud, Gilbert", title: "#1999: Nathalie", expectedRank: 1999 },
      { artist: "Doors, The", title: "#2000: Touch Me", expectedRank: 2000 },
      { artist: "Arnaert, Geike", title: "Zoutelande", expectedRank: 1997 },
    ];

    for (const testCase of cases) {
      await env.DB.prepare("DELETE FROM live_cache").run();
      const fetchLiveFeed = vi.fn<typeof fetch>().mockResolvedValue(
        jsonResponse({
          data: [
            {
              artist: testCase.artist,
              title: testCase.title,
              startdatetime: "2026-12-25T00:59:00",
              enddatetime: "2026-12-25T01:04:00",
            },
          ],
          success: true,
        }),
      );

      const app = createApp({
        now: () => new Date("2026-12-25T00:01:00Z"),
        fetchLiveFeed,
      });

      const body = (await (await getCurrent(app)).json()) as CurrentSongResponse;
      expect(body.source, `${testCase.artist} - ${testCase.title}`).toBe("live");
      expect(body.song?.rank, `${testCase.artist} - ${testCase.title}`).toBe(
        testCase.expectedRank,
      );
    }
  });

  it("sets Cache-Control: no-store on /api/current responses", async () => {
    const app = createApp({
      now: () => new Date("2026-12-25T00:06:00Z"),
      fetchLiveFeed: vi.fn<typeof fetch>().mockResolvedValue(
        jsonResponse({
          data: [
            {
              artist: "BLØF",
              title: "Zaterdag",
              startdatetime: "2026-12-25T01:05:30",
              enddatetime: "2026-12-25T01:09:30",
            },
          ],
        }),
      ),
    });

    const res = await getCurrent(app);
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it("holds the last matched live song across error, empty, and unmatched misses, accepts answers, and expires after LIVE_STICKY_MAX_AGE_SEC", async () => {
    // At 2026-12-25T00:06:00Z (01:06 CET), schedule is on #1998 while live matches #1996
    let currentMs = Date.parse("2026-12-25T00:06:00Z");
    const fetchLiveFeed = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse({
          data: [
            {
              artist: "Blue Öyster Cult",
              title: "Don't Fear The Reaper",
              startdatetime: "2026-12-25T01:05:30",
              enddatetime: "2026-12-25T01:10:00",
            },
          ],
        }),
      )
      .mockResolvedValueOnce(new Response("Service Unavailable", { status: 503 }))
      .mockResolvedValueOnce(jsonResponse({ data: [] }))
      .mockResolvedValueOnce(
        jsonResponse({
          data: [
            {
              artist: "NOS Journaal",
              title: "Nieuws van 01:00",
              startdatetime: "2026-12-25T01:07:00",
              enddatetime: "2026-12-25T01:09:00",
            },
          ],
        }),
      )
      .mockResolvedValueOnce(new Response("Service Unavailable", { status: 503 }));

    const app = createApp({
      now: () => new Date(currentMs),
      fetchLiveFeed,
    });

    // Initial confirmed live match: #1996
    const first = (await (await getCurrent(app)).json()) as CurrentSongResponse;
    expect(first.source).toBe("live");
    expect(first.song?.rank).toBe(1996);

    // +15s: HTTP 503 error -> holds #1996
    currentMs += 15_000;
    const afterError = (await (await getCurrent(app)).json()) as CurrentSongResponse;
    expect(afterError.source).toBe("live");
    expect(afterError.song?.rank).toBe(1996);

    // +30s: empty payload -> holds #1996
    currentMs += 15_000;
    const afterEmpty = (await (await getCurrent(app)).json()) as CurrentSongResponse;
    expect(afterEmpty.source).toBe("live");
    expect(afterEmpty.song?.rank).toBe(1996);

    // +45s: unmatched NOS Journaal -> holds #1996
    currentMs += 15_000;
    const unmatchedRes = await getCurrent(app);
    const unmatchedBody = (await unmatchedRes.json()) as CurrentSongResponse;
    expect(unmatchedBody.source).toBe("live");
    expect(unmatchedBody.song?.rank).toBe(1996);

    // Verify POST /api/answers accepts an answer for #1996 during the sticky hold
    const playerRes = await app.request(
      "/api/players",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayName: "StickyPlayer" }),
      },
      env,
      createExecutionContext(),
    );
    expect(playerRes.status).toBe(201);
    const player = (await playerRes.json()) as PlayerResponse;

    const answerRes = await app.request(
      "/api/answers",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          playerId: player.id,
          songRank: 1996,
          answer: "More cowbell",
        }),
      },
      env,
      createExecutionContext(),
    );
    expect(answerRes.status).toBe(201);
    const answerBody = (await answerRes.json()) as SubmitAnswerResponse;
    expect(answerBody.isCorrect).toBe(true);

    // Advance past LIVE_STICKY_MAX_AGE_SEC from the original confirmed match (matched_at was NOT bumped).
    // At 00:11:01Z (01:11:01 CET), the static schedule is on #1997 (01:09:05-01:12:55 CET).
    currentMs =
      Date.parse("2026-12-25T00:06:00Z") + (LIVE_STICKY_MAX_AGE_SEC + 1) * 1000;
    const expired = (await (await getCurrent(app)).json()) as CurrentSongResponse;
    expect(expired.source).toBe("schedule");
    expect(expired.song?.rank).toBe(1997);
    expect(fetchLiveFeed).toHaveBeenCalledTimes(5);
  });

  it("ignores backwards countdown rank regressions within sticky window, advances forward immediately, and self-heals after expiry", async () => {
    let currentMs = Date.parse("2026-12-25T00:06:00Z");
    const fetchLiveFeed = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse({
          data: [
            {
              artist: "Blue Öyster Cult",
              title: "Don't Fear The Reaper",
              startdatetime: "2026-12-25T01:05:30",
              enddatetime: "2026-12-25T01:10:00",
            },
          ],
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          data: [
            {
              artist: "BLØF",
              title: "Zaterdag",
              startdatetime: "2026-12-25T01:05:45",
              enddatetime: "2026-12-25T01:10:00",
            },
          ],
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          data: [
            {
              artist: "Smashing Pumpkins",
              title: "Disarm",
              startdatetime: "2026-12-25T01:06:15",
              enddatetime: "2026-12-25T01:10:30",
            },
          ],
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          data: [
            {
              artist: "BLØF",
              title: "Zaterdag",
              startdatetime: "2026-12-25T01:11:00",
              enddatetime: "2026-12-25T01:15:00",
            },
          ],
        }),
      );

    const app = createApp({
      now: () => new Date(currentMs),
      fetchLiveFeed,
    });

    // 1. Confirmed match #1996
    const first = (await (await getCurrent(app)).json()) as CurrentSongResponse;
    expect(first.source).toBe("live");
    expect(first.song?.rank).toBe(1996);

    // 2. Regression to #1998 within sticky window -> ignored, holds #1996
    currentMs += 15_000;
    const regressed = (await (await getCurrent(app)).json()) as CurrentSongResponse;
    expect(regressed.source).toBe("live");
    expect(regressed.song?.rank).toBe(1996);

    // 3. Forward advance to #1995 (1995 < 1996) -> accepted immediately
    currentMs += 15_000;
    const advanced = (await (await getCurrent(app)).json()) as CurrentSongResponse;
    expect(advanced.source).toBe("live");
    expect(advanced.song?.rank).toBe(1995);

    // 4. After sticky window expires from #1995's matched_at, different rank (#1998) self-heals
    currentMs += (LIVE_STICKY_MAX_AGE_SEC + 1) * 1000;
    const healed = (await (await getCurrent(app)).json()) as CurrentSongResponse;
    expect(healed.source).toBe("live");
    expect(healed.song?.rank).toBe(1998);
    expect(fetchLiveFeed).toHaveBeenCalledTimes(4);
  });

  it("tightens future-start skew to 10s so queued upcoming tracks are not shown early", async () => {
    // UTC 2026-12-25T00:06:00Z == CET 2026-12-25T01:06:00+01:00
    const app30s = createApp({
      now: () => new Date("2026-12-25T00:06:00Z"),
      fetchLiveFeed: vi.fn<typeof fetch>().mockResolvedValue(
        jsonResponse({
          data: [
            {
              artist: "BLØF",
              title: "Zaterdag",
              startdatetime: "2026-12-25T01:02:00",
              enddatetime: "2026-12-25T01:06:10",
            },
            {
              artist: "BLØF & Geike Arnaert",
              title: "Zoutelande",
              startdatetime: "2026-12-25T01:06:30",
              enddatetime: "2026-12-25T01:10:00",
            },
          ],
        }),
      ),
    });

    const body30s = (await (await getCurrent(app30s)).json()) as CurrentSongResponse;
    expect(body30s.source).toBe("live");
    expect(body30s.song?.rank).toBe(1998);

    // Now the upcoming song starts 5s in the future (within 10s skew) -> transitions to #1997
    await env.DB.prepare("DELETE FROM live_cache").run();
    const app5s = createApp({
      now: () => new Date("2026-12-25T00:06:25Z"),
      fetchLiveFeed: vi.fn<typeof fetch>().mockResolvedValue(
        jsonResponse({
          data: [
            {
              artist: "BLØF",
              title: "Zaterdag",
              startdatetime: "2026-12-25T01:02:00",
              enddatetime: "2026-12-25T01:06:30",
            },
            {
              artist: "BLØF & Geike Arnaert",
              title: "Zoutelande",
              startdatetime: "2026-12-25T01:06:30",
              enddatetime: "2026-12-25T01:10:00",
            },
          ],
        }),
      ),
    });

    const body5s = (await (await getCurrent(app5s)).json()) as CurrentSongResponse;
    expect(body5s.source).toBe("live");
    expect(body5s.song?.rank).toBe(1997);
  });

  it("prevents concurrent stale fetch responses (old rank or error) from overwriting a newer live_cache match", async () => {
    const baseSec = Math.floor(Date.parse("2026-12-25T00:06:00Z") / 1000);

    // Case 1: Delayed Request A returns old #1998; Request B finishes first with #1996
    await env.DB.prepare(
      `INSERT INTO live_cache (id, fetched_at, raw_artist, raw_title, matched_rank, matched_at, status)
       VALUES (1, ?1, 'BLØF', 'Zaterdag', 1998, ?1, 'matched')`,
    )
      .bind(baseSec - 30)
      .run();

    let releaseDelayed!: () => void;
    const delayedGate = new Promise<void>((resolve) => {
      releaseDelayed = resolve;
    });
    let callCount = 0;

    const raceFetch1 = vi.fn<typeof fetch>().mockImplementation(async () => {
      callCount += 1;
      if (callCount === 1) {
        await delayedGate;
        return jsonResponse({
          data: [
            {
              artist: "BLØF",
              title: "Zaterdag",
              startdatetime: "2026-12-25T01:05:30",
              enddatetime: "2026-12-25T01:09:30",
            },
          ],
        });
      }
      return jsonResponse({
        data: [
          {
            artist: "Blue Öyster Cult",
            title: "Don't Fear The Reaper",
            startdatetime: "2026-12-25T01:05:50",
            enddatetime: "2026-12-25T01:10:00",
          },
        ],
      });
    });

    const raceApp1 = createApp({
      now: () => new Date(baseSec * 1000),
      fetchLiveFeed: raceFetch1,
    });

    const reqAPromise = getCurrent(raceApp1);
    const reqBPromise = getCurrent(raceApp1);
    const reqBBody = (await (await reqBPromise).json()) as CurrentSongResponse;
    expect(reqBBody.source).toBe("live");
    expect(reqBBody.song?.rank).toBe(1996);

    releaseDelayed();
    const reqABody = (await (await reqAPromise).json()) as CurrentSongResponse;
    expect(reqABody.source).toBe("live");
    expect(reqABody.song?.rank).toBe(1996);

    const cacheAfter1 = await env.DB.prepare(
      "SELECT matched_rank, status FROM live_cache WHERE id = 1",
    ).first<{ matched_rank: number | null; status: string }>();
    expect(cacheAfter1).toEqual({ matched_rank: 1996, status: "matched" });

    const followUp1 = (await (
      await getCurrent(raceApp1)
    ).json()) as CurrentSongResponse;
    expect(followUp1.source).toBe("live");
    expect(followUp1.song?.rank).toBe(1996);

    // Case 2: Delayed Request A fails with HTTP 503; Request B finishes first with #1996
    await env.DB.prepare(
      `INSERT OR REPLACE INTO live_cache (id, fetched_at, raw_artist, raw_title, matched_rank, matched_at, status)
       VALUES (1, ?1, 'BLØF', 'Zaterdag', 1998, ?1, 'matched')`,
    )
      .bind(baseSec - 30)
      .run();

    let releaseDelayedErr!: () => void;
    const delayedErrGate = new Promise<void>((resolve) => {
      releaseDelayedErr = resolve;
    });
    let errCallCount = 0;

    const raceFetch2 = vi.fn<typeof fetch>().mockImplementation(async () => {
      errCallCount += 1;
      if (errCallCount === 1) {
        await delayedErrGate;
        return new Response("Service Unavailable", { status: 503 });
      }
      return jsonResponse({
        data: [
          {
            artist: "Blue Öyster Cult",
            title: "Don't Fear The Reaper",
            startdatetime: "2026-12-25T01:05:50",
            enddatetime: "2026-12-25T01:10:00",
          },
        ],
      });
    });

    const raceApp2 = createApp({
      now: () => new Date(baseSec * 1000),
      fetchLiveFeed: raceFetch2,
    });

    const errReqAPromise = getCurrent(raceApp2);
    const errReqBPromise = getCurrent(raceApp2);
    const resB2 = await errReqBPromise;
    expect(((await resB2.json()) as CurrentSongResponse).song?.rank).toBe(1996);

    releaseDelayedErr();
    const resA2 = await errReqAPromise;
    const bodyA2 = (await resA2.json()) as CurrentSongResponse;
    expect(bodyA2.source).toBe("live");
    expect(bodyA2.song?.rank).toBe(1996);

    const cacheAfter2 = await env.DB.prepare(
      "SELECT matched_rank, status FROM live_cache WHERE id = 1",
    ).first<{ matched_rank: number | null; status: string }>();
    expect(cacheAfter2).toEqual({ matched_rank: 1996, status: "matched" });

    const followUp2 = (await (
      await getCurrent(raceApp2)
    ).json()) as CurrentSongResponse;
    expect(followUp2.source).toBe("live");
    expect(followUp2.song?.rank).toBe(1996);
  });
});

const REGRESSION_SONGS: RawCsvSong[] = [
  {
    rank: 1532,
    artist: "One Direction",
    title: "Best Song Ever",
    year: 2013,
    dateCet: "2026-12-26",
    timeSlotCet: "12:00-13:00",
    dateEet: "2026-12-26",
    timeSlotEet: "13:00-14:00",
    difficulty: "Easy",
    question: "Which documentary concert film was promoted with Best Song Ever?",
    answer: "This Is Us",
  },
  {
    rank: 1531,
    artist: "Kanye West & Jay-Z",
    title: "..In Paris",
    year: 2011,
    dateCet: "2026-12-26",
    timeSlotCet: "12:00-13:00",
    dateEet: "2026-12-26",
    timeSlotEet: "13:00-14:00",
    difficulty: "Medium",
    question: "On which 2011 collaborative album does this track appear?",
    answer: "Watch the Throne",
  },
  {
    rank: 1535,
    artist: "2Pac",
    title: "Dear Mama",
    year: 1995,
    dateCet: "2026-12-26",
    timeSlotCet: "12:00-13:00",
    dateEet: "2026-12-26",
    timeSlotEet: "13:00-14:00",
    difficulty: "Medium",
    question: "What was the name of Tupac Shakur's mother?",
    answer: "Afeni Shakur",
  },
  {
    rank: 1125,
    artist: "2Pac ft. Dr. Dre",
    title: "California Love",
    year: 1995,
    dateCet: "2026-12-26",
    timeSlotCet: "12:00-13:00",
    dateEet: "2026-12-26",
    timeSlotEet: "13:00-14:00",
    difficulty: "Easy",
    question: "Which US state is celebrated in California Love?",
    answer: "California",
  },
  {
    rank: 953,
    artist: "P!nk",
    title: "Try",
    year: 2012,
    dateCet: "2026-12-26",
    timeSlotCet: "12:00-13:00",
    dateEet: "2026-12-26",
    timeSlotEet: "13:00-14:00",
    difficulty: "Easy",
    question: "On which P!nk studio album does Try appear?",
    answer: "The Truth About Love",
  },
  {
    rank: 262,
    artist: "A-ha",
    title: "Take On Me",
    year: 1984,
    dateCet: "2026-12-26",
    timeSlotCet: "12:00-13:00",
    dateEet: "2026-12-26",
    timeSlotEet: "13:00-14:00",
    difficulty: "Easy",
    question: "Which country is A-ha from?",
    answer: "Norway",
  },
  {
    rank: 1357,
    artist: "ABBA",
    title: "S.O.S.",
    year: 1975,
    dateCet: "2026-12-26",
    timeSlotCet: "12:00-13:00",
    dateEet: "2026-12-26",
    timeSlotEet: "13:00-14:00",
    difficulty: "Easy",
    question: "Which country is ABBA from?",
    answer: "Sweden",
  },
];

describe("Live feed censored title and compact/stylized artist regressions", () => {
  beforeEach(async () => {
    await applyTestMigrations(env.DB);
    await env.DB.prepare("DELETE FROM live_cache").run();
    await seedSongs(buildSchedule(REGRESSION_SONGS), env.DB);
  });

  it("advances immediately via corroborated #<rank> prefix when live title diverges from censored DB title", async () => {
    let currentMs = Date.parse("2026-12-26T11:24:00Z");
    const fetchLiveFeed = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse({
          data: [
            {
              artist: "One Direction",
              title: "#1532: Best Song Ever",
              startdatetime: "2026-12-26T12:23:50",
              enddatetime: "2026-12-26T12:27:08",
            },
          ],
          success: true,
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          data: [
            {
              artist: "Jay Z & Kanye West",
              title: "#1531: Niggas In Paris",
              startdatetime: "2026-12-26T12:24:10",
              enddatetime: "2026-12-26T12:27:40",
            },
          ],
          success: true,
        }),
      );

    const app = createApp({
      now: () => new Date(currentMs),
      fetchLiveFeed,
    });

    const first = (await (await getCurrent(app)).json()) as CurrentSongResponse;
    expect(first.source).toBe("live");
    expect(first.song?.rank).toBe(1532);

    currentMs += 15_000;
    const second = (await (await getCurrent(app)).json()) as CurrentSongResponse;
    expect(second.source).toBe("live");
    expect(second.song?.rank).toBe(1531);
    expect(second.liveMeta?.rawArtist).toBe("Jay Z & Kanye West");
    expect(second.liveMeta?.rawTitle).toBe("#1531: Niggas In Paris");
  });

  it("matches spaceless/punctuated and stylized artist/title variants even without #<rank> prefix", async () => {
    const cases: Array<{ artist: string; title: string; expectedRank: number }> = [
      { artist: "2 Pac", title: "#1535: Dear Mama", expectedRank: 1535 },
      { artist: "2 Pac", title: "Dear Mama", expectedRank: 1535 },
      { artist: "2 Pac", title: "California Love", expectedRank: 1125 },
      { artist: "Pink", title: "Try", expectedRank: 953 },
      { artist: "Aha", title: "Take On Me", expectedRank: 262 },
      { artist: "ABBA", title: "SOS", expectedRank: 1357 },
    ];

    for (const testCase of cases) {
      await env.DB.prepare("DELETE FROM live_cache").run();
      const fetchLiveFeed = vi.fn<typeof fetch>().mockResolvedValue(
        jsonResponse({
          data: [
            {
              artist: testCase.artist,
              title: testCase.title,
              startdatetime: "2026-12-26T12:23:50",
              enddatetime: "2026-12-26T12:27:40",
            },
          ],
          success: true,
        }),
      );

      const app = createApp({
        now: () => new Date("2026-12-26T11:24:00Z"),
        fetchLiveFeed,
      });

      const body = (await (await getCurrent(app)).json()) as CurrentSongResponse;
      expect(body.source, `${testCase.artist} - ${testCase.title}`).toBe("live");
      expect(body.song?.rank, `${testCase.artist} - ${testCase.title}`).toBe(
        testCase.expectedRank,
      );
    }
  });
});
