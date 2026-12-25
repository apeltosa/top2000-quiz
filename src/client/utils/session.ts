export const SESSION_STORAGE_KEY = "top2000_player_session";
import { MAX_DISPLAY_NAME_LENGTH } from "../../shared/constants.ts";

export {
  buildUrlWithoutRestore,
  extractRestorePlayerId,
} from "../../shared/session-restore.ts";

export { MAX_DISPLAY_NAME_LENGTH };

export interface StoredPlayerSession {
  id: string;
  displayName: string;
}

export type DisplayNameValidation =
  | { ok: true; value: string }
  | {
      ok: false;
      error: string;
      code: "DISPLAY_NAME_EMPTY" | "DISPLAY_NAME_TOO_LONG";
    };

export function validateDisplayName(raw: string): DisplayNameValidation {
  const value = raw.trim();
  if (value.length === 0) {
    return {
      ok: false,
      error: "Please enter a display name.",
      code: "DISPLAY_NAME_EMPTY",
    };
  }
  if (value.length > MAX_DISPLAY_NAME_LENGTH) {
    return {
      ok: false,
      error: `Display name must be ${MAX_DISPLAY_NAME_LENGTH} characters or fewer.`,
      code: "DISPLAY_NAME_TOO_LONG",
    };
  }
  return { ok: true, value };
}

export function loadStoredSession(): StoredPlayerSession | null {
  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) {
      return null;
    }

    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) {
      clearStoredSession();
      return null;
    }

    const candidate = parsed as { id?: unknown; displayName?: unknown };
    if (
      typeof candidate.id !== "string" ||
      candidate.id.trim().length === 0 ||
      typeof candidate.displayName !== "string" ||
      candidate.displayName.trim().length === 0
    ) {
      clearStoredSession();
      return null;
    }

    return {
      id: candidate.id.trim(),
      displayName: candidate.displayName.trim(),
    };
  } catch {
    clearStoredSession();
    return null;
  }
}

export function saveStoredSession(session: StoredPlayerSession): boolean {
  try {
    window.localStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({
        id: session.id,
        displayName: session.displayName,
      }),
    );
    return true;
  } catch {
    // Ignore storage quota or privacy-mode errors so gameplay can continue
    return false;
  }
}

export function clearStoredSession(): void {
  try {
    window.localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Ignore storage errors when clearing malformed state
  }
}
