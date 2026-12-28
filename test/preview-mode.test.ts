import { describe, expect, it } from "vitest";
import {
  buildUrlWithoutPreview,
  clampPreviewRank,
  isPreviewPath,
  isPreviewUiButtonVisible,
  parsePreviewLocation,
} from "../src/shared/preview-mode.ts";

describe("preview mode helpers", () => {
  describe("clampPreviewRank", () => {
    it("rounds and clamps ranks to 1..2000", () => {
      expect(clampPreviewRank(0)).toBe(1);
      expect(clampPreviewRank(-10)).toBe(1);
      expect(clampPreviewRank(1)).toBe(1);
      expect(clampPreviewRank(1000.4)).toBe(1000);
      expect(clampPreviewRank(1000.6)).toBe(1001);
      expect(clampPreviewRank(2000)).toBe(2000);
      expect(clampPreviewRank(9999)).toBe(2000);
    });
  });

  describe("isPreviewPath", () => {
    it("matches /preview regardless of trailing slashes or casing", () => {
      expect(isPreviewPath("/preview")).toBe(true);
      expect(isPreviewPath("/preview/")).toBe(true);
      expect(isPreviewPath("/preview///")).toBe(true);
      expect(isPreviewPath("/PREVIEW")).toBe(true);
    });

    it("does not match other paths", () => {
      expect(isPreviewPath("/")).toBe(false);
      expect(isPreviewPath("/quiz")).toBe(false);
      expect(isPreviewPath("/preview/nested")).toBe(false);
      expect(isPreviewPath("/preview-mode")).toBe(false);
    });
  });

  describe("parsePreviewLocation", () => {
    it("returns disabled defaults for a normal URL", () => {
      expect(parsePreviewLocation({ pathname: "/", search: "" })).toEqual({
        enabled: false,
        rank: 2000,
        finalDay: false,
      });
    });

    it("enables preview mode via ?demo=1 with optional rank and finalDay", () => {
      expect(parsePreviewLocation({ pathname: "/", search: "?demo=1" })).toEqual(
        { enabled: true, rank: 2000, finalDay: false },
      );
      expect(
        parsePreviewLocation({ pathname: "/", search: "?demo=1&rank=1000" }),
      ).toEqual({ enabled: true, rank: 1000, finalDay: false });
      expect(
        parsePreviewLocation({ pathname: "/", search: "?demo=1&finalDay=1" }),
      ).toEqual({ enabled: true, rank: 2000, finalDay: true });
    });

    it("enables preview mode via /preview path with optional params", () => {
      expect(parsePreviewLocation({ pathname: "/preview", search: "" })).toEqual(
        { enabled: true, rank: 2000, finalDay: false },
      );
      expect(
        parsePreviewLocation({ pathname: "/preview/", search: "" }),
      ).toEqual({ enabled: true, rank: 2000, finalDay: false });
      expect(
        parsePreviewLocation({ pathname: "/preview", search: "?rank=1" }),
      ).toEqual({ enabled: true, rank: 1, finalDay: false });
      expect(
        parsePreviewLocation({
          pathname: "/preview",
          search: "?rank=42&finalDay=1",
        }),
      ).toEqual({ enabled: true, rank: 42, finalDay: true });
    });

    it("enables preview mode via ?preview=1", () => {
      expect(
        parsePreviewLocation({ pathname: "/", search: "?preview=1&rank=500" }),
      ).toEqual({ enabled: true, rank: 500, finalDay: false });
    });

    it("clamps out-of-range ranks and falls back to 2000 on invalid ranks", () => {
      expect(
        parsePreviewLocation({ pathname: "/preview", search: "?rank=0" }),
      ).toEqual({ enabled: true, rank: 1, finalDay: false });
      expect(
        parsePreviewLocation({ pathname: "/preview", search: "?rank=9999" }),
      ).toEqual({ enabled: true, rank: 2000, finalDay: false });
      expect(
        parsePreviewLocation({ pathname: "/preview", search: "?rank=abc" }),
      ).toEqual({ enabled: true, rank: 2000, finalDay: false });
      expect(
        parsePreviewLocation({ pathname: "/preview", search: "?rank=-5" }),
      ).toEqual({ enabled: true, rank: 2000, finalDay: false });
    });
  });

  describe("buildUrlWithoutPreview", () => {
    it("resets /preview and /preview/ to /", () => {
      expect(
        buildUrlWithoutPreview({ pathname: "/preview", search: "", hash: "" }),
      ).toBe("/");
      expect(
        buildUrlWithoutPreview({ pathname: "/preview/", search: "", hash: "" }),
      ).toBe("/");
    });

    it("strips demo, preview, rank, and finalDay while preserving other params and hash", () => {
      expect(
        buildUrlWithoutPreview({
          pathname: "/preview",
          search: "?lang=nl&demo=1&preview=1&rank=42&finalDay=1&at=2026-12-26T12:00:00Z",
          hash: "#top",
        }),
      ).toBe("/?lang=nl&at=2026-12-26T12%3A00%3A00Z#top");
    });

    it("preserves non-preview paths when stripping preview params", () => {
      expect(
        buildUrlWithoutPreview({
          pathname: "/quiz",
          search: "?demo=1&rank=100&lang=en",
          hash: "#card",
        }),
      ).toBe("/quiz?lang=en#card");
    });
  });

  describe("isPreviewUiButtonVisible", () => {
    const startUtc = Date.UTC(2026, 11, 24, 23, 0, 0) / 1000;

    it("returns false when state is null", () => {
      expect(isPreviewUiButtonVisible(null)).toBe(false);
    });

    it("returns true only during pre_broadcast before broadcastStartUtc", () => {
      expect(
        isPreviewUiButtonVisible({
          status: "pre_broadcast",
          broadcastStartUtc: startUtc,
          nowUtcSec: startUtc - 1,
        }),
      ).toBe(true);
    });

    it("returns false at or after broadcastStartUtc even if status is pre_broadcast", () => {
      expect(
        isPreviewUiButtonVisible({
          status: "pre_broadcast",
          broadcastStartUtc: startUtc,
          nowUtcSec: startUtc,
        }),
      ).toBe(false);
      expect(
        isPreviewUiButtonVisible({
          status: "pre_broadcast",
          broadcastStartUtc: startUtc,
          nowUtcSec: startUtc + 60,
        }),
      ).toBe(false);
    });

    it("returns false when broadcastStartUtc is null", () => {
      expect(
        isPreviewUiButtonVisible({
          status: "pre_broadcast",
          broadcastStartUtc: null,
          nowUtcSec: startUtc - 100,
        }),
      ).toBe(false);
    });

    it("returns false once broadcast is playing, in intermission, or post_broadcast", () => {
      expect(
        isPreviewUiButtonVisible({
          status: "playing",
          broadcastStartUtc: startUtc,
          nowUtcSec: startUtc - 100,
        }),
      ).toBe(false);
      expect(
        isPreviewUiButtonVisible({
          status: "intermission",
          broadcastStartUtc: startUtc,
          nowUtcSec: startUtc + 3600,
        }),
      ).toBe(false);
      expect(
        isPreviewUiButtonVisible({
          status: "post_broadcast",
          broadcastStartUtc: startUtc,
          nowUtcSec: startUtc + 86400,
        }),
      ).toBe(false);
    });
  });
});
