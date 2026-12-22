export type LogLevel = "info" | "warn" | "error";

export interface LogMeta {
  [key: string]: unknown;
}

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function emit(level: LogLevel, event: string, meta?: LogMeta): void {
  const line = JSON.stringify({
    level,
    event,
    ...(meta ?? {}),
  });
  if (level === "error") {
    console.error(line);
  } else if (level === "warn") {
    console.warn(line);
  } else {
    console.log(line);
  }
}

export function logInfo(event: string, meta?: LogMeta): void {
  emit("info", event, meta);
}

export function logWarn(event: string, meta?: LogMeta): void {
  emit("warn", event, meta);
}

export function logError(event: string, meta?: LogMeta): void {
  emit("error", event, meta);
}
