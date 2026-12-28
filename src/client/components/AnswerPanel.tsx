import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { MAX_ANSWER_LENGTH } from "../../shared/constants.ts";
import { getPointsMultiplier } from "../../shared/double-points.ts";
import type {
  PlayerAttempt,
  SubmitAnswerResponse,
} from "../../shared/types.ts";
import { ApiError, submitAnswer } from "../api.ts";
import { useI18n } from "../i18n/context.tsx";
import { translateApiError } from "../i18n/translations.ts";

interface AnswerPanelProps {
  songRank: number;
  points: number;
  playerId: string | null;
  attempt: PlayerAttempt | null;
  officialAnswer?: string;
  isDemo?: boolean;
  isSpeedBonusActive?: boolean;
  isDoublePointsDay?: boolean;
  onSubmitted: (
    songRank: number,
    submittedText: string,
    response: SubmitAnswerResponse,
  ) => void;
  onRefreshCurrent: () => void;
}

export function AnswerPanel({
  songRank,
  points,
  playerId,
  attempt,
  officialAnswer,
  isDemo = false,
  isSpeedBonusActive = false,
  isDoublePointsDay = false,
  onSubmitted,
  onRefreshCurrent,
}: AnswerPanelProps) {
  const { lang, t } = useI18n();
  const [answerText, setAnswerText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setAnswerText("");
    setError(null);
    setSubmitting(false);
  }, [songRank]);

  if (attempt !== null) {
    const methodHint = attempt.isCorrect
      ? (t.answer.matchMethods[attempt.matchMethod] ?? null)
      : null;
    const showSpeedBonusPill = attempt.isCorrect && attempt.speedBonus;
    const showDoublePointsPill = attempt.isCorrect && attempt.doublePoints;
    const awardedUnit =
      attempt.pointsAwarded === 1 ? t.common.ptSingular : t.common.ptPlural;

    return (
      <div
        className={`answer-reveal ${
          attempt.isCorrect ? "answer-reveal-correct" : "answer-reveal-wrong"
        }`}
        role="status"
        aria-live="polite"
      >
        <div className="answer-reveal-header">
          <span className="answer-reveal-badge">
            {attempt.isCorrect ? (
              <svg
                className="answer-reveal-icon"
                viewBox="0 0 20 20"
                width="16"
                height="16"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M10 1.5L12.1 6.7L17.6 7.1L13.4 10.6L14.7 16L10 13.1L5.3 16L6.6 10.6L2.4 7.1L7.9 6.7L10 1.5Z"
                  fill="currentColor"
                />
              </svg>
            ) : (
              <svg
                className="answer-reveal-icon"
                viewBox="0 0 20 20"
                width="15"
                height="15"
                fill="none"
                aria-hidden="true"
              >
                <circle cx="10" cy="10" r="7.5" stroke="currentColor" strokeWidth="1.6" />
                <path
                  d="M7.5 7.5L12.5 12.5M12.5 7.5L7.5 12.5"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                />
              </svg>
            )}
            {attempt.isCorrect
              ? t.answer.correctBadge(attempt.pointsAwarded, awardedUnit)
              : t.answer.wrongBadge}
          </span>
          {(showDoublePointsPill || showSpeedBonusPill || methodHint) && (
            <div className="answer-reveal-pills">
              {showDoublePointsPill && (
                <span className="answer-double-points-pill">
                  {t.answer.doublePointsPill}
                </span>
              )}
              {showSpeedBonusPill && (
                <span className="answer-speed-bonus-pill">
                  {t.answer.speedBonusPill}
                </span>
              )}
              {methodHint && (
                <span className="answer-match-hint">{methodHint}</span>
              )}
            </div>
          )}
        </div>

        <p className="answer-detail">
          <span className="answer-detail-label">{t.answer.yourAnswerLabel}</span>{" "}
          <span>{attempt.submittedText}</span>
        </p>

        {officialAnswer !== undefined && (
          <p className="answer-detail answer-official">
            <span className="answer-detail-label">
              {t.answer.officialAnswerLabel}
            </span>{" "}
            <strong>{officialAnswer}</strong>
          </p>
        )}

        <p className="answer-locked-note">{t.answer.lockedNote}</p>
      </div>
    );
  }

  const displayedPoints =
    points *
    getPointsMultiplier({
      doublePoints: isDoublePointsDay,
      speedBonus: isSpeedBonusActive,
    });
  const pointsUnit =
    displayedPoints === 1 ? t.common.ptSingular : t.common.ptPlural;
  const inputLabel = isDoublePointsDay
    ? isSpeedBonusActive
      ? t.answer.inputLabelDoubleDaySpeedBonus(displayedPoints, pointsUnit)
      : t.answer.inputLabelDoubleDay(displayedPoints, pointsUnit)
    : isSpeedBonusActive
      ? t.answer.inputLabelSpeedBonus(displayedPoints, pointsUnit)
      : t.answer.inputLabel(displayedPoints, pointsUnit);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = answerText.trim();
    if (!playerId) {
      setError(t.answer.needNameError);
      return;
    }
    if (trimmed.length === 0) {
      setError(t.answer.emptyError);
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const response = await submitAnswer({
        playerId,
        songRank,
        answer: trimmed,
        isDemo,
        doublePointsPreview: isDemo && isDoublePointsDay,
        lang,
      });
      onSubmitted(songRank, trimmed, response);
    } catch (err) {
      const message = translateApiError(t, err, t.answer.submitError, {
        answer: MAX_ANSWER_LENGTH,
      });
      if (err instanceof ApiError && err.status === 409) {
        setError(message);
        onRefreshCurrent();
      } else {
        setError(message);
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className="answer-form" onSubmit={(e) => void handleSubmit(e)}>
      <label className="field-label" htmlFor="quiz-answer-input">
        {inputLabel}
      </label>
      <div className="answer-input-row">
        <input
          id="quiz-answer-input"
          className="field-input"
          type="text"
          value={answerText}
          onChange={(e) => {
            setAnswerText(e.target.value);
            if (error) setError(null);
          }}
          placeholder={t.answer.placeholder}
          autoComplete="off"
          disabled={submitting || !playerId}
        />
        <button
          type="submit"
          className="btn-primary answer-submit-btn"
          disabled={submitting || !playerId || answerText.trim().length === 0}
        >
          {submitting ? t.answer.submitting : t.answer.submit}
        </button>
      </div>
      <p className="answer-hint">{t.answer.hint}</p>
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
