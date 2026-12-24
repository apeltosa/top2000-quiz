import type { Language } from "../../shared/types.ts";

export function parseDemoParam(
  raw: string | undefined,
): { ok: true; isDemo: boolean } | { ok: false; error: string } {
  if (raw === undefined || raw === "" || raw === "0") {
    return { ok: true, isDemo: false };
  }
  if (raw === "1") {
    return { ok: true, isDemo: true };
  }
  return { ok: false, error: "demo query parameter must be 0 or 1" };
}

export function parseLangParam(
  raw: string | undefined,
): { ok: true; lang: Language } | { ok: false; error: string } {
  if (raw === undefined || raw.trim() === "") {
    return { ok: true, lang: "en" };
  }
  const normalized = raw.trim().toLowerCase();
  if (normalized === "en" || normalized === "nl") {
    return { ok: true, lang: normalized };
  }
  return { ok: false, error: "lang query parameter must be en or nl" };
}
