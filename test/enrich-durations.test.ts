import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_CHECKPOINT_PATH,
  DEFAULT_CSV_PATH,
  DEFAULT_DELAY_MS,
  DEFAULT_DURATION_SEC,
  MAX_DURATION_SEC,
  MIN_DURATION_SEC,
  type DurationCheckpoint,
  clampDurationSec,
  enrichSongsDurations,
  fetchSongDuration,
  parseCliArgs,
} from "../scripts/enrich-durations.ts";

describe("clampDurationSec", () => {
  it("clamps durations to 90-900 seconds and defaults invalid values to 230", () => {
    expect(clampDurationSec(45)).toBe(MIN_DURATION_SEC);
    expect(clampDurationSec(90)).toBe(90);
    expect(clampDurationSec(354.6)).toBe(355);
    expect(clampDurationSec(900)).toBe(900);
    expect(clampDurationSec(1800)).toBe(MAX_DURATION_SEC);
    expect(clampDurationSec(0)).toBe(DEFAULT_DURATION_SEC);
    expect(clampDurationSec(-12)).toBe(DEFAULT_DURATION_SEC);
    expect(clampDurationSec(Number.NaN)).toBe(DEFAULT_DURATION_SEC);
  });
});

describe("fetchSongDuration", () => {
  it("uses Deezer as primary source and normalizes diacritics and edition suffixes", async () => {
    const fetchFn = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      expect(url).toContain("https://api.deezer.com/search?q=");
      return new Response(
        JSON.stringify({
          data: [
            {
              title: "Other Song",
              artist: { name: "Someone Else" },
              duration: 180,
            },
            {
              title: "Don't Fear The Reaper",
              artist: { name: "Blue Oyster Cult" },
              duration: 308,
            },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    });

    const result = await fetchSongDuration(
      {
        rank: 100,
        artist: "Blue Öyster Cult",
        title: "Don’t Fear The Reaper (Albumversie)",
      },
      { fetchFn, nowFn: () => new Date("2026-12-22T13:00:00Z") },
    );

    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(result.cacheable).toBe(true);
    expect(result.entry).toEqual({
      rank: 100,
      artist: "Blue Öyster Cult",
      title: "Don’t Fear The Reaper (Albumversie)",
      durationSec: 308,
      source: "deezer",
      matchedArtist: "Blue Oyster Cult",
      matchedTitle: "Don't Fear The Reaper",
      rawDurationSec: 308,
      fetchedAt: "2026-12-22T13:00:00.000Z",
    });
  });

  it("clamps outlier durations returned by Deezer", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => {
      return new Response(
        JSON.stringify({
          data: [
            {
              title: "Close To The Edge",
              artist: { name: "Yes" },
              duration: 1122,
            },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    });

    const result = await fetchSongDuration(
      { rank: 1615, artist: "Yes", title: "Close To The Edge (Albumversie)" },
      { fetchFn, nowFn: () => new Date("2026-12-22T13:00:00Z") },
    );

    expect(result.entry.durationSec).toBe(900);
    expect(result.entry.rawDurationSec).toBe(1122);
    expect(result.entry.source).toBe("deezer");
  });

  it("falls back to iTunes Search when Deezer has no match and converts milliseconds to seconds", async () => {
    const urls: string[] = [];
    const fetchFn = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      urls.push(url);
      if (url.startsWith("https://api.deezer.com/search")) {
        return new Response(JSON.stringify({ data: [] }), { status: 200 });
      }
      expect(url).toContain("https://itunes.apple.com/search?term=");
      expect(url).toContain("entity=song");
      expect(url).toContain("limit=5");
      return new Response(
        JSON.stringify({
          results: [
            {
              trackName: "Zaterdag",
              artistName: "Bløf",
              trackTimeMillis: 282400,
            },
          ],
        }),
        { status: 200 },
      );
    });

    const result = await fetchSongDuration(
      { rank: 1200, artist: "BLØF", title: "Zaterdag" },
      { fetchFn, nowFn: () => new Date("2026-12-22T13:00:00Z") },
    );

    expect(urls).toHaveLength(2);
    expect(result.cacheable).toBe(true);
    expect(result.entry).toEqual({
      rank: 1200,
      artist: "BLØF",
      title: "Zaterdag",
      durationSec: 282,
      source: "itunes",
      matchedArtist: "Bløf",
      matchedTitle: "Zaterdag",
      rawDurationSec: 282,
      fetchedAt: "2026-12-22T13:00:00.000Z",
    });
  });

  it("falls back to iTunes when Deezer fails with HTTP 500", async () => {
    const fetchFn = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.startsWith("https://api.deezer.com/search")) {
        return new Response("upstream error", { status: 500 });
      }
      return new Response(
        JSON.stringify({
          results: [
            {
              trackName: "Short Intro",
              artistName: "Janis Joplin",
              trackTimeMillis: 45000,
            },
          ],
        }),
        { status: 200 },
      );
    });

    const result = await fetchSongDuration(
      { rank: 1636, artist: "Janis Joplin", title: "Short Intro" },
      { fetchFn, nowFn: () => new Date("2026-12-22T13:00:00Z") },
    );

    expect(result.cacheable).toBe(true);
    expect(result.entry.source).toBe("itunes");
    expect(result.entry.durationSec).toBe(90);
    expect(result.entry.rawDurationSec).toBe(45);
  });

  it("defaults unmatched tracks to 230 seconds and marks them cacheable", async () => {
    const fetchFn = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.startsWith("https://api.deezer.com/search")) {
        return new Response(
          JSON.stringify({
            data: [
              {
                title: "Completely Different",
                artist: { name: "Wrong Band" },
                duration: 210,
              },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ results: [] }), { status: 200 });
    });

    const result = await fetchSongDuration(
      { rank: 999, artist: "Obscure Artist", title: "Missing Track" },
      { fetchFn, nowFn: () => new Date("2026-12-22T13:00:00Z") },
    );

    expect(result.cacheable).toBe(true);
    expect(result.entry).toEqual({
      rank: 999,
      artist: "Obscure Artist",
      title: "Missing Track",
      durationSec: 230,
      source: "default",
      fetchedAt: "2026-12-22T13:00:00.000Z",
    });
  });

  it("returns 230s with cacheable=false when providers fail with network or HTTP errors", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => {
      throw new Error("network down");
    });

    const result = await fetchSongDuration(
      { rank: 500, artist: "Queen", title: "Bohemian Rhapsody" },
      { fetchFn, nowFn: () => new Date("2026-12-22T13:00:00Z") },
    );

    expect(result.cacheable).toBe(false);
    expect(result.entry.durationSec).toBe(230);
    expect(result.entry.source).toBe("default");
  });
});

describe("enrichSongsDurations", () => {
  it("skips checkpointed songs, respects limit, sleeps between fetches, and saves incrementally", async () => {
    const existing: DurationCheckpoint = {
      "2000": {
        rank: 2000,
        artist: "The Doors",
        title: "Touch Me",
        durationSec: 192,
        source: "deezer",
        fetchedAt: "2026-12-22T12:00:00.000Z",
      },
    };

    const songs = [
      { rank: 2000, artist: "The Doors", title: "Touch Me" },
      { rank: 1999, artist: "Gilbert Bécaud", title: "Nathalie" },
      { rank: 1998, artist: "Artist Two", title: "Song Two" },
      { rank: 1997, artist: "Artist Three", title: "Song Three" },
    ];

    const fetchedQueries: string[] = [];
    const fetchFn = vi.fn<typeof fetch>(async (input) => {
      const url = new URL(String(input));
      const q = url.searchParams.get("q") ?? "";
      fetchedQueries.push(q);
      if (q.includes("Nathalie")) {
        return new Response(
          JSON.stringify({
            data: [
              {
                title: "Nathalie",
                artist: { name: "Gilbert Becaud" },
                duration: 245,
              },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({
          data: [
            {
              title: "Song Two",
              artist: { name: "Artist Two" },
              duration: 210,
            },
          ],
        }),
        { status: 200 },
      );
    });

    const sleepCalls: number[] = [];
    const savedCounts: number[] = [];

    const summary = await enrichSongsDurations(songs, {
      checkpoint: existing,
      limit: 2,
      delayMs: 150,
      fetchFn,
      sleepFn: async (ms) => {
        sleepCalls.push(ms);
      },
      nowFn: () => new Date("2026-12-22T13:05:00Z"),
      onSave: async (checkpoint) => {
        savedCounts.push(Object.keys(checkpoint).length);
      },
    });

    expect(fetchedQueries).toEqual([
      "Gilbert Bécaud Nathalie",
      "Artist Two Song Two",
    ]);
    expect(sleepCalls).toEqual([150]);
    expect(savedCounts).toEqual([2, 3]);
    expect(summary.skipped).toBe(1);
    expect(summary.fetched).toBe(2);
    expect(summary.transientFailures).toBe(0);
    expect(summary.checkpoint["2000"]?.durationSec).toBe(192);
    expect(summary.checkpoint["1999"]?.durationSec).toBe(245);
    expect(summary.checkpoint["1998"]?.durationSec).toBe(210);
    expect(summary.checkpoint["1997"]).toBeUndefined();
  });

  it("does not checkpoint transient provider errors so resumed runs retry them", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => {
      return new Response("rate limited", { status: 429 });
    });

    const saved = vi.fn(async () => {});
    const summary = await enrichSongsDurations(
      [{ rank: 10, artist: "Queen", title: "Somebody To Love" }],
      {
        checkpoint: {},
        delayMs: 0,
        fetchFn,
        onSave: saved,
      },
    );

    expect(summary.transientFailures).toBe(1);
    expect(summary.fetched).toBe(0);
    expect(summary.checkpoint["10"]).toBeUndefined();
    expect(saved).not.toHaveBeenCalled();
  });
});

describe("parseCliArgs", () => {
  it("uses defaults when no flags are provided", () => {
    expect(parseCliArgs([])).toEqual({
      limit: undefined,
      delayMs: DEFAULT_DELAY_MS,
      checkpointPath: DEFAULT_CHECKPOINT_PATH,
      csvPath: DEFAULT_CSV_PATH,
    });
  });

  it("parses --limit, --delay-ms, --checkpoint, and --csv flags", () => {
    expect(
      parseCliArgs([
        "--limit",
        "15",
        "--delay-ms=400",
        "--checkpoint",
        "tmp/out.json",
        "--csv=docs/custom.csv",
      ]),
    ).toEqual({
      limit: 15,
      delayMs: 400,
      checkpointPath: "tmp/out.json",
      csvPath: "docs/custom.csv",
    });
  });

  it("throws on invalid numeric flags", () => {
    expect(() => parseCliArgs(["--limit", "0"])).toThrow(/limit/i);
    expect(() => parseCliArgs(["--delay-ms", "-5"])).toThrow(/delay-ms/i);
  });
});
