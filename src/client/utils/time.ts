/** Formats a UTC epoch-seconds slot window in the given IANA timezone. */
export function formatSlotWindow(
  slotStartUtc: number,
  slotEndUtc: number,
  timeZone?: string,
  locale = "en-GB",
  localFallback = "Local",
): { label: string; zoneName: string } {
  const startDate = new Date(slotStartUtc * 1000);
  const endDate = new Date(slotEndUtc * 1000);

  const dateFmt = new Intl.DateTimeFormat(locale, {
    timeZone,
    day: "numeric",
    month: "short",
  });

  const timeFmt = new Intl.DateTimeFormat(locale, {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

  const zoneFmt = new Intl.DateTimeFormat(locale, {
    timeZone,
    timeZoneName: "short",
  });

  const zonePart = zoneFmt
    .formatToParts(startDate)
    .find((part) => part.type === "timeZoneName");

  return {
    label: `${dateFmt.format(startDate)} · ${timeFmt.format(startDate)}–${timeFmt.format(endDate)}`,
    zoneName: zonePart?.value ?? timeZone ?? localFallback,
  };
}

export function formatCountdown(remainingSec: number): string {
  const clamped = Math.max(0, Math.floor(remainingSec));
  const days = Math.floor(clamped / 86400);
  const hours = Math.floor((clamped % 86400) / 3600);
  const minutes = Math.floor((clamped % 3600) / 60);
  const seconds = clamped % 60;

  const hh = String(hours).padStart(2, "0");
  const mm = String(minutes).padStart(2, "0");
  const ss = String(seconds).padStart(2, "0");

  return days > 0 ? `${days}d ${hh}:${mm}:${ss}` : `${hh}:${mm}:${ss}`;
}

export function formatMmSs(seconds: number): string {
  const clamped = Math.max(0, Math.floor(seconds));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function getLocalTimeZoneName(localFallback = "Local"): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || localFallback;
  } catch {
    return localFallback;
  }
}
