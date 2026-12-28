import { type FormEvent, useEffect, useState } from "react";
import { MAX_RANK, MIN_RANK } from "../../shared/constants.ts";
import { useI18n } from "../i18n/context.tsx";

export { MAX_RANK, MIN_RANK };
const PRESET_RANKS = [2000, 1000, 1] as const;

export interface PreviewBarProps {
  currentRank: number;
  isLoading?: boolean;
  onJumpToRank: (rank: number) => void;
  onExit: () => void;
  isFinalDayPreview?: boolean;
  onToggleFinalDayPreview?: () => void;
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
  isFinalDayPreview = false,
  onToggleFinalDayPreview,
}: PreviewBarProps) {
  const { t } = useI18n();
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
      setInputError(t.preview.errWholeNumber);
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isSafeInteger(parsed) || parsed < MIN_RANK || parsed > MAX_RANK) {
      setInputError(t.preview.errRange(MIN_RANK, MAX_RANK));
      return;
    }
    setInputError(null);
    onJumpToRank(parsed);
  }

  return (
    <section
      className="preview-bar"
      aria-label={t.preview.sectionLabel}
    >
      <div className="preview-bar-banner">
        <div className="preview-bar-title-group">
          <span className="preview-pill">{t.preview.pill}</span>
          <span className="preview-bar-note">{t.preview.note}</span>
        </div>
        <button
          type="button"
          className="preview-btn-exit"
          onClick={onExit}
        >
          {t.preview.exit}
        </button>
      </div>

      <div className="preview-controls-row">
        <button
          type="button"
          className="preview-btn"
          onClick={handlePrev}
          disabled={!canGoPrev || isLoading}
          aria-label={t.preview.prevAria(canGoPrev, currentRank + 1)}
        >
          {t.preview.prev(canGoPrev ? currentRank + 1 : undefined)}
        </button>
        <button
          type="button"
          className="preview-btn"
          onClick={handleRandom}
          disabled={isLoading}
          aria-label={t.preview.randomAria}
        >
          {t.preview.random}
        </button>
        <button
          type="button"
          className="preview-btn"
          onClick={handleNext}
          disabled={!canGoNext || isLoading}
          aria-label={t.preview.nextAria(canGoNext, currentRank - 1)}
        >
          {t.preview.next(canGoNext ? currentRank - 1 : undefined)}
        </button>
      </div>

      <div className="preview-jump-row">
        <form
          className="preview-jump-form"
          onSubmit={handleJumpSubmit}
          noValidate
        >
          <label htmlFor="preview-rank-input" className="preview-jump-label">
            {t.preview.rankLabel}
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
            {t.preview.go}
          </button>
        </form>

        <div className="preview-presets" role="group" aria-label={t.preview.presetsAria}>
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
          {onToggleFinalDayPreview && (
            <button
              type="button"
              className={`preview-chip preview-chip-final-day${
                isFinalDayPreview ? " preview-chip-final-day-active" : ""
              }`}
              onClick={onToggleFinalDayPreview}
              aria-pressed={isFinalDayPreview}
              aria-label={t.preview.finalDayToggleAria(isFinalDayPreview)}
            >
              ✦ {t.preview.finalDayToggle}
            </button>
          )}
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
