import { type FormEvent, type KeyboardEvent, useState } from "react";
import type { PlayerResponse } from "../../shared/types.ts";
import { updatePlayerDisplayName } from "../api.ts";
import {
  MAX_DISPLAY_NAME_LENGTH,
  validateDisplayName,
} from "../utils/session.ts";
import { CornerFlourishes, StainedGlassCrest } from "./ArtNouveauFrames.tsx";

export interface HeaderProps {
  player: PlayerResponse | null;
  onPlayerUpdated: (player: PlayerResponse) => void;
  isPreviewMode?: boolean;
  onTogglePreview?: () => void;
}

export function Header({
  player,
  onPlayerUpdated,
  isPreviewMode = false,
  onTogglePreview,
}: HeaderProps) {
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  function startEditing() {
    if (!player) {
      return;
    }
    setDraftName(player.displayName);
    setError(null);
    setEditing(true);
  }

  function cancelEditing() {
    setEditing(false);
    setError(null);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      cancelEditing();
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!player || saving) {
      return;
    }

    const validation = validateDisplayName(draftName);
    if (!validation.ok) {
      setError(validation.error);
      return;
    }

    if (validation.value === player.displayName) {
      setEditing(false);
      setError(null);
      return;
    }

    setError(null);
    setSaving(true);
    try {
      const updated = await updatePlayerDisplayName(player.id, validation.value);
      onPlayerUpdated(updated);
      setEditing(false);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not update display name. Please try again.",
      );
    } finally {
      setSaving(false);
    }
  }

  const trimmedLength = draftName.trim().length;
  const overLimit = trimmedLength > MAX_DISPLAY_NAME_LENGTH;

  return (
    <header className="app-header">
      <CornerFlourishes variant="gold" />
      <StainedGlassCrest />
      <p className="app-kicker">NPO Radio 2 · 2026</p>
      <h1 className="app-title">Top 2000 Quiz</h1>

      {onTogglePreview && (
        <div className="preview-header-bar">
          {isPreviewMode && (
            <span className="preview-header-badge" role="status">
              Preview Mode · Demo Scoring
            </span>
          )}
          <button
            type="button"
            className={`preview-header-toggle${isPreviewMode ? " preview-header-toggle-active" : ""}`}
            onClick={onTogglePreview}
            aria-pressed={isPreviewMode}
          >
            {isPreviewMode ? "Exit Preview" : "Preview Mode"}
          </button>
        </div>
      )}

      {player && !editing && (
        <div className="header-player">
          <span className="player-greeting">
            Playing as <strong className="player-name">{player.displayName}</strong>
          </span>
          <button
            type="button"
            className="btn-header-ghost"
            onClick={startEditing}
            aria-label="Edit display name"
          >
            Edit
          </button>
        </div>
      )}

      {player && editing && (
        <form
          className="player-edit-form"
          onSubmit={handleSubmit}
          noValidate
        >
          <div className="player-edit-row">
            <label htmlFor="header-display-name" className="sr-only">
              Display name
            </label>
            <input
              id="header-display-name"
              type="text"
              className={`player-edit-input${error || overLimit ? " field-input-invalid" : ""}`}
              value={draftName}
              onChange={(event) => {
                setDraftName(event.target.value);
                if (error) {
                  setError(null);
                }
              }}
              onKeyDown={handleKeyDown}
              autoFocus
              disabled={saving}
              aria-invalid={Boolean(error || overLimit)}
              aria-describedby={error ? "header-edit-error" : undefined}
            />
            <button
              type="submit"
              className="btn-header-save"
              disabled={saving}
            >
              {saving ? "Saving…" : "Save"}
            </button>
            <button
              type="button"
              className="btn-header-ghost"
              onClick={cancelEditing}
              disabled={saving}
            >
              Cancel
            </button>
          </div>
          {error && (
            <p
              id="header-edit-error"
              className="header-edit-error"
              role="alert"
            >
              {error}
            </p>
          )}
        </form>
      )}
    </header>
  );
}
