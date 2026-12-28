import { describe, expect, it } from "vitest";
import { isLessBoringBannerVisible } from "../src/shared/less-boring-banner.ts";

describe("isLessBoringBannerVisible", () => {
  it("returns false when state is null or pre_broadcast", () => {
    expect(isLessBoringBannerVisible(null)).toBe(false);
    expect(
      isLessBoringBannerVisible({
        status: "pre_broadcast",
        songRank: null,
        upcomingSongRank: 2000,
      }),
    ).toBe(false);
    expect(
      isLessBoringBannerVisible({
        status: "pre_broadcast",
        songRank: 900,
        upcomingSongRank: 900,
      }),
    ).toBe(false);
  });

  it("returns false while playing songs before rank #900 or with invalid/missing rank", () => {
    expect(
      isLessBoringBannerVisible({
        status: "playing",
        songRank: 2000,
        upcomingSongRank: 1999,
      }),
    ).toBe(false);
    expect(
      isLessBoringBannerVisible({
        status: "playing",
        songRank: 1000,
        upcomingSongRank: 999,
      }),
    ).toBe(false);
    expect(
      isLessBoringBannerVisible({
        status: "playing",
        songRank: 901,
        upcomingSongRank: 900,
      }),
    ).toBe(false);
    expect(
      isLessBoringBannerVisible({
        status: "playing",
        songRank: null,
        upcomingSongRank: 899,
      }),
    ).toBe(false);
    expect(
      isLessBoringBannerVisible({
        status: "playing",
        songRank: 0,
        upcomingSongRank: null,
      }),
    ).toBe(false);
    expect(
      isLessBoringBannerVisible({
        status: "playing",
        songRank: -1,
        upcomingSongRank: null,
      }),
    ).toBe(false);
  });

  it("returns true while playing songs from rank #900 down to #1", () => {
    expect(
      isLessBoringBannerVisible({
        status: "playing",
        songRank: 900,
        upcomingSongRank: 899,
      }),
    ).toBe(true);
    expect(
      isLessBoringBannerVisible({
        status: "playing",
        songRank: 899,
        upcomingSongRank: 898,
      }),
    ).toBe(true);
    expect(
      isLessBoringBannerVisible({
        status: "playing",
        songRank: 500,
        upcomingSongRank: 499,
      }),
    ).toBe(true);
    expect(
      isLessBoringBannerVisible({
        status: "playing",
        songRank: 1,
        upcomingSongRank: null,
      }),
    ).toBe(true);
  });

  it("returns false during intermission before song #900 starts", () => {
    expect(
      isLessBoringBannerVisible({
        status: "intermission",
        songRank: null,
        upcomingSongRank: 2000,
      }),
    ).toBe(false);
    expect(
      isLessBoringBannerVisible({
        status: "intermission",
        songRank: null,
        upcomingSongRank: 901,
      }),
    ).toBe(false);
    expect(
      isLessBoringBannerVisible({
        status: "intermission",
        songRank: null,
        upcomingSongRank: 900,
      }),
    ).toBe(false);
  });

  it("returns true during intermission after song #900 starts and before broadcast end", () => {
    expect(
      isLessBoringBannerVisible({
        status: "intermission",
        songRank: null,
        upcomingSongRank: 899,
      }),
    ).toBe(true);
    expect(
      isLessBoringBannerVisible({
        status: "intermission",
        songRank: null,
        upcomingSongRank: 1,
      }),
    ).toBe(true);
    expect(
      isLessBoringBannerVisible({
        status: "intermission",
        songRank: null,
        upcomingSongRank: null,
      }),
    ).toBe(true);
  });

  it("returns false in post_broadcast", () => {
    expect(
      isLessBoringBannerVisible({
        status: "post_broadcast",
        songRank: null,
        upcomingSongRank: null,
      }),
    ).toBe(false);
    expect(
      isLessBoringBannerVisible({
        status: "post_broadcast",
        songRank: 1,
        upcomingSongRank: null,
      }),
    ).toBe(false);
  });
});
