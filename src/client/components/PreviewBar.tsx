import { type FormEvent, useEffect, useState } from "react";
import { MAX_RANK, MIN_RANK } from "../../shared/constants.ts";

export { MAX_RANK, MIN_RANK };
const PRESET_RANKS = [2000, 1000, 1] as const;

export interface PreviewBarProps {
  currentRank: number;
  isLoading?: boolean;
  onJumpToRank: (rank: number) => void;
  onExit: () => void;
}

function pickRandomRank(excludeRank: number): number {
  const count = MAX_RANK - MIN_RANK + 1;
  let candidate = MIN_RANK + Math.floor(Math.random() * count);
  if (candidate === excludeRank) {
    candidate = excludeRank < MAX_RANK ? excludeRank + 1 : MIN_RANK;
  }
  return candidate;
}

export function PreviewBar({
  currentRank,
  isLoading = false,
  onJumpToRank,
  onExit,
}: PreviewBarProps) {
  const [rankInput, setRankInput] = useState(String(currentRank));
  const [inputError, setInputError] = useState<string | null>(null);

  useEffect(() => {
    setRankInput(String(currentRank));
    setInputError(null);
  }, [currentRank]);

  const canGoPrev = currentRank < MAX_RANK;
  const canGoNext = currentRank > MIN_RANK;

  function handlePrev() {
    if (!canGoPrev) {
      return;
    }
    onJumpToRank(Math.min(MAX_RANK, currentRank + 1));
  }

  function handleNext() {
    if (!canGoNext) {
      return;
    }
    onJumpToRank(Math.max(MIN_RANK, currentRank - 1));
  }

  function handleRandom() {
    onJumpToRank(pickRandomRank(currentRank));
  }

  function handleJumpSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = rankInput.trim();
    if (!/^\d+$/.test(trimmed)) {
      setInputError("Enter a whole number from 1 to 2000.");
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isSafeInteger(parsed) || parsed < MIN_RANK || parsed > MAX_RANK) {
      setInputError("Rank must be between 1 and 2000.");
      return;
    }
    setInputError(null);
    onJumpToRank(parsed);
  }

  return (
    <section
      className="preview-bar"
      aria-label="Preview mode controls"
    >
      <div className="preview-bar-banner">
        <div className="preview-bar-title-group">
          <span className="preview-pill">Preview Mode</span>
          <span className="preview-bar-note">
            Demo answers stay separate from the live leaderboard.
          </span>
        </div>
        <button
          type="button"
          className="preview-btn-exit"
          onClick={onExit}
        >
          Exit Preview
        </button>
      </div>

      <div className="preview-controls-row">
        <button
          type="button"
          className="preview-btn"
          onClick={handlePrev}
          disabled={!canGoPrev || isLoading}
          aria-label={
            canGoPrev
              ? `Previous song, rank #${currentRank + 1}`
              : "Previous song (at opening rank #2000)"
          }
        >
          ← Prev{canGoPrev ? ` #${currentRank + 1}` : ""}
        </button>
        <button
          type="button"
          className="preview-btn"
          onClick={handleRandom}
          disabled={isLoading}
          aria-label="Jump to random song"
        >
          Random
        </button>
        <button
          type="button"
          className="preview-btn"
          onClick={handleNext}
          disabled={!canGoNext || isLoading}
          aria-label={
            canGoNext
              ? `Next song, rank #${currentRank - 1}`
              : "Next song (at final rank #1)"
          }
        >
          {canGoNext ? `#${currentRank - 1} ` : ""}Next →
        </button>
      </div>

      <div className="preview-jump-row">
        <form
          className="preview-jump-form"
          onSubmit={handleJumpSubmit}
          noValidate
        >
          <label htmlFor="preview-rank-input" className="preview-jump-label">
            Rank #
          </label>
          <input
            id="preview-rank-input"
            type="number"
            inputMode="numeric"
            min={MIN_RANK}
            max={MAX_RANK}
            step={1}
            className={`preview-rank-input${inputError ? " preview-rank-input-invalid" : ""}`}
            value={rankInput}
            onChange={(event) => {
              setRankInput(event.target.value);
              if (inputError) {
                setInputError(null);
              }
            }}
            disabled={isLoading}
            aria-invalid={Boolean(inputError)}
            aria-describedby={inputError ? "preview-rank-error" : undefined}
          />
          <button
            type="submit"
            className="preview-btn preview-btn-go"
            disabled={isLoading}
          >
            Go
          </button>
        </form>

        <div className="preview-presets" role="group" aria-label="Preset ranks">
          {PRESET_RANKS.map((preset) => {
            const active = currentRank === preset;
            return (
              <button
                key={preset}
                type="button"
                className={`preview-chip${active ? " preview-chip-active" : ""}`}
                onClick={() => onJumpToRank(preset)}
                disabled={isLoading}
                aria-pressed={active}
              >
                #{preset}
              </button>
            );
          })}
        </div>
      </div>

      {inputError && (
        <p id="preview-rank-error" className="preview-error" role="alert">
          {inputError}
        </p>
      )}
    </section>
  );
}
