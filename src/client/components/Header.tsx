import { type FormEvent, type KeyboardEvent, useState } from "react";
import type { PlayerResponse } from "../../shared/types.ts";
import { updatePlayerDisplayName } from "../api.ts";
import { useI18n } from "../i18n/context.tsx";
import { translateApiError } from "../i18n/translations.ts";
import {
  MAX_DISPLAY_NAME_LENGTH,
  validateDisplayName,
} from "../utils/session.ts";
import {
  CornerFlourishes,
  FinaleStarbursts,
  StainedGlassCrest,
} from "./ArtNouveauFrames.tsx";
import { LanguageSwitcher } from "./LanguageSwitcher.tsx";

export interface HeaderProps {
  player: PlayerResponse | null;
  onPlayerUpdated: (player: PlayerResponse) => void;
  isPreviewMode?: boolean;
  onTogglePreview?: () => void;
  isDoublePointsDay?: boolean;
  showLessBoringBanner?: boolean;
}

export function Header({
  player,
  onPlayerUpdated,
  isPreviewMode = false,
  onTogglePreview,
  isDoublePointsDay = false,
  showLessBoringBanner = false,
}: HeaderProps) {
  const { t } = useI18n();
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
      setError(
        validation.code === "DISPLAY_NAME_EMPTY"
          ? t.errors.DISPLAY_NAME_EMPTY
          : t.errors.DISPLAY_NAME_TOO_LONG(MAX_DISPLAY_NAME_LENGTH),
      );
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
        translateApiError(t, err, t.header.updateNameError, {
          displayName: MAX_DISPLAY_NAME_LENGTH,
        }),
      );
    } finally {
      setSaving(false);
    }
  }

  const trimmedLength = draftName.trim().length;
  const overLimit = trimmedLength > MAX_DISPLAY_NAME_LENGTH;

  return (
    <header
      className={`app-header${isDoublePointsDay ? " app-header-final-day" : ""}`}
    >
      <CornerFlourishes variant="gold" />
      {isDoublePointsDay && <FinaleStarbursts />}
      {showLessBoringBanner && !isDoublePointsDay && (
        <div className="header-corner-banner" role="note">
          <span className="header-corner-banner-text">
            {t.header.lessBoringBanner}
          </span>
        </div>
      )}
      <StainedGlassCrest />
      <p className="app-kicker">NPO Radio 2 · 2026</p>
      <h1 className="app-title">Top 2000 Quiz</h1>
      {isDoublePointsDay && (
        <div className="final-day-header-ribbon" role="status">
          <span aria-hidden="true">✦</span> {t.finalDay.headerRibbon}{" "}
          <span aria-hidden="true">✦</span>
        </div>
      )}

      <div className="preview-header-bar">
        <LanguageSwitcher variant="header" />
        {onTogglePreview && (
          <>
            {isPreviewMode && (
              <span className="preview-header-badge" role="status">
                {t.header.previewBadge}
              </span>
            )}
            <button
              type="button"
              className={`preview-header-toggle${isPreviewMode ? " preview-header-toggle-active" : ""}`}
              onClick={onTogglePreview}
              aria-pressed={isPreviewMode}
            >
              {isPreviewMode ? t.header.exitPreview : t.header.enterPreview}
            </button>
          </>
        )}
      </div>

      {player && !editing && (
        <div className="header-player">
          <span className="player-greeting">
            {t.header.playingAs}{" "}
            <strong className="player-name">{player.displayName}</strong>
          </span>
          <button
            type="button"
            className="btn-header-ghost"
            onClick={startEditing}
            aria-label={t.header.editAriaLabel}
          >
            {t.header.edit}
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
              {t.header.displayNameLabel}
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
              {saving ? t.header.saving : t.header.save}
            </button>
            <button
              type="button"
              className="btn-header-ghost"
              onClick={cancelEditing}
              disabled={saving}
            >
              {t.header.cancel}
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
