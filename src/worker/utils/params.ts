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
