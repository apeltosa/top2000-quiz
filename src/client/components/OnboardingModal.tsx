import { type FormEvent, useState } from "react";
import type { PlayerResponse } from "../../shared/types.ts";
import { createPlayer } from "../api.ts";
import {
  MAX_DISPLAY_NAME_LENGTH,
  validateDisplayName,
} from "../utils/session.ts";
import {
  CornerFlourishes,
  OrnamentalDivider,
  StainedGlassCrest,
} from "./ArtNouveauFrames.tsx";

export interface OnboardingModalProps {
  onCreated: (player: PlayerResponse) => void;
}

export function OnboardingModal({ onCreated }: OnboardingModalProps) {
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
      setError(validation.error);
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const player = await createPlayer(validation.value);
      onCreated(player);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not save your display name. Please try again.",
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
        <StainedGlassCrest compact />
        <p className="app-kicker modal-kicker">NPO Radio 2 · 2026</p>
        <h2 id="onboarding-title" className="modal-title">
          Join the Top 2000 Quiz
        </h2>
        <OrnamentalDivider variant="gold" className="modal-divider" />
        <p id="onboarding-subtitle" className="modal-copy">
          Pick a display name for the leaderboard before you start playing. You
          can change it anytime from the header.
        </p>

        <form onSubmit={handleSubmit} noValidate>
          <label htmlFor="onboarding-display-name" className="field-label">
            Display name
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
            placeholder="e.g. Freddie"
            autoComplete="nickname"
            autoFocus
            disabled={submitting}
            aria-invalid={Boolean(error || overLimit)}
            aria-describedby={
              error ? "onboarding-meta onboarding-error" : "onboarding-meta"
            }
          />
          <div id="onboarding-meta" className="field-meta">
            <span>Shown on the quiz leaderboard</span>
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
            {submitting ? "Joining…" : "Start playing"}
          </button>
        </form>
      </div>
    </div>
  );
}
