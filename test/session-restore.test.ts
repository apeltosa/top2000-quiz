import { describe, expect, it } from "vitest";
import { MAX_PLAYER_ID_LENGTH } from "../src/shared/constants.ts";
import {
  buildUrlWithoutRestore,
  extractRestorePlayerId,
} from "../src/shared/session-restore.ts";

describe("session restore helpers", () => {
  describe("extractRestorePlayerId", () => {
    it("extracts a valid UUID restore parameter", () => {
      const id = "9fb1f8f9-5072-4451-8910-9bac07f92391";
      expect(extractRestorePlayerId(`?restore=${id}`)).toBe(id);
    });

    it("trims surrounding whitespace", () => {
      const id = "9fb1f8f9-5072-4451-8910-9bac07f92391";
      expect(extractRestorePlayerId(`?restore=%20${id}%20`)).toBe(id);
    });

    it("returns null when missing or blank", () => {
      expect(extractRestorePlayerId("")).toBeNull();
      expect(extractRestorePlayerId("?lang=nl")).toBeNull();
      expect(extractRestorePlayerId("?restore=")).toBeNull();
      expect(extractRestorePlayerId("?restore=%20%20")).toBeNull();
    });

    it("rejects player IDs longer than MAX_PLAYER_ID_LENGTH", () => {
      const tooLong = "a".repeat(MAX_PLAYER_ID_LENGTH + 1);
      expect(extractRestorePlayerId(`?restore=${tooLong}`)).toBeNull();

      const exactMax = "a".repeat(MAX_PLAYER_ID_LENGTH);
      expect(extractRestorePlayerId(`?restore=${exactMax}`)).toBe(exactMax);
    });

    it("works alongside other query parameters", () => {
      const id = "9fb1f8f9-5072-4451-8910-9bac07f92391";
      expect(extractRestorePlayerId(`?lang=nl&restore=${id}&demo=0`)).toBe(id);
    });
  });

  describe("buildUrlWithoutRestore", () => {
    it("strips restore cleanly when it is the only query parameter", () => {
      expect(
        buildUrlWithoutRestore({
          pathname: "/",
          search: "?restore=9fb1f8f9-5072-4451-8910-9bac07f92391",
          hash: "",
        }),
      ).toBe("/");

      expect(
        buildUrlWithoutRestore({
          pathname: "/quiz",
          search: "?restore=abc",
          hash: "",
        }),
      ).toBe("/quiz");
    });

    it("preserves other query parameters and hash fragment", () => {
      expect(
        buildUrlWithoutRestore({
          pathname: "/",
          search: "?lang=nl&restore=9fb1f8f9-5072-4451-8910-9bac07f92391&demo=1",
          hash: "#top",
        }),
      ).toBe("/?lang=nl&demo=1#top");
    });

    it("leaves URL unchanged when restore is absent", () => {
      expect(
        buildUrlWithoutRestore({
          pathname: "/",
          search: "?lang=nl",
          hash: "#board",
        }),
      ).toBe("/?lang=nl#board");
    });
  });
});
