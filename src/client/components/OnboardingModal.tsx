import { type FormEvent, useState } from "react";
import type { PlayerResponse } from "../../shared/types.ts";
import { createPlayer } from "../api.ts";
import { useI18n } from "../i18n/context.tsx";
import { translateApiError } from "../i18n/translations.ts";
import {
  MAX_DISPLAY_NAME_LENGTH,
  validateDisplayName,
} from "../utils/session.ts";
import {
  CornerFlourishes,
  OrnamentalDivider,
  StainedGlassCrest,
} from "./ArtNouveauFrames.tsx";
import { LanguageSwitcher } from "./LanguageSwitcher.tsx";

export interface OnboardingModalProps {
  onCreated: (player: PlayerResponse) => void;
}

export function OnboardingModal({ onCreated }: OnboardingModalProps) {
  const { t } = useI18n();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const trimmedLength = name.trim().length;
  const overLimit = trimmedLength > MAX_DISPLAY_NAME_LENGTH;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) {
      return;
    }

    const validation = validateDisplayName(name);
    if (!validation.ok) {
      setError(
        validation.code === "DISPLAY_NAME_EMPTY"
          ? t.errors.DISPLAY_NAME_EMPTY
          : t.errors.DISPLAY_NAME_TOO_LONG(MAX_DISPLAY_NAME_LENGTH),
      );
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const player = await createPlayer(validation.value);
      onCreated(player);
    } catch (err) {
      setError(
        translateApiError(t, err, t.onboarding.saveNameError, {
          displayName: MAX_DISPLAY_NAME_LENGTH,
        }),
      );
      setSubmitting(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
      aria-describedby="onboarding-subtitle"
    >
      <div className="modal-card">
        <CornerFlourishes variant="gold" />
        <div className="modal-lang-bar">
          <LanguageSwitcher variant="vellum" />
        </div>
        <StainedGlassCrest compact />
        <p className="app-kicker modal-kicker">NPO Radio 2 · 2026</p>
        <h2 id="onboarding-title" className="modal-title">
          {t.onboarding.title}
        </h2>
        <OrnamentalDivider variant="gold" className="modal-divider" />
        <p id="onboarding-subtitle" className="modal-copy">
          {t.onboarding.subtitle}
        </p>

        <form onSubmit={handleSubmit} noValidate>
          <label htmlFor="onboarding-display-name" className="field-label">
            {t.onboarding.displayNameLabel}
          </label>
          <input
            id="onboarding-display-name"
            type="text"
            className={`field-input${error || overLimit ? " field-input-invalid" : ""}`}
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              if (error) {
                setError(null);
              }
            }}
            placeholder={t.onboarding.placeholder}
            autoComplete="nickname"
            autoFocus
            disabled={submitting}
            aria-invalid={Boolean(error || overLimit)}
            aria-describedby={
              error ? "onboarding-meta onboarding-error" : "onboarding-meta"
            }
          />
          <div id="onboarding-meta" className="field-meta">
            <span>{t.onboarding.metaHint}</span>
            <span
              className={`field-counter${overLimit ? " field-counter-over" : ""}`}
            >
              {trimmedLength}/{MAX_DISPLAY_NAME_LENGTH}
            </span>
          </div>

          {error && (
            <p id="onboarding-error" className="field-error" role="alert">
              {error}
            </p>
          )}

          <button
            type="submit"
            className="btn-primary modal-submit"
            disabled={submitting}
          >
            {submitting ? t.onboarding.submitting : t.onboarding.submit}
          </button>
        </form>
      </div>
    </div>
  );
}
