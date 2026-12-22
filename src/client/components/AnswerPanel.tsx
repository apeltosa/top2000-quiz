import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import type {
  MatchMethod,
  PlayerAttempt,
  SubmitAnswerResponse,
} from "../../shared/types.ts";
import { ApiError, submitAnswer } from "../api.ts";

interface AnswerPanelProps {
  songRank: number;
  points: number;
  playerId: string | null;
  attempt: PlayerAttempt | null;
  officialAnswer?: string;
  isDemo?: boolean;
  onSubmitted: (
    songRank: number,
    submittedText: string,
    response: SubmitAnswerResponse,
  ) => void;
  onRefreshCurrent: () => void;
}

function matchMethodLabel(method: MatchMethod): string | null {
  switch (method) {
    case "variant":
      return "Matched accepted variant";
    case "fuzzy":
      return "Accepted close spelling";
    case "partial":
      return "Accepted partial name";
    case "ai":
      return "Verified by AI judge";
    default:
      return null;
  }
}

export function AnswerPanel({
  songRank,
  points,
  playerId,
  attempt,
  officialAnswer,
  isDemo = false,
  onSubmitted,
  onRefreshCurrent,
}: AnswerPanelProps) {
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
      ? matchMethodLabel(attempt.matchMethod)
      : null;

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
            {attempt.isCorrect
              ? `Correct! +${attempt.pointsAwarded} ${
                  attempt.pointsAwarded === 1 ? "pt" : "pts"
                }`
              : "Not quite · 0 pts"}
          </span>
          {methodHint && <span className="answer-match-hint">{methodHint}</span>}
        </div>

        <p className="answer-detail">
          <span className="answer-detail-label">Your answer:</span>{" "}
          <span>{attempt.submittedText}</span>
        </p>

        {officialAnswer !== undefined && (
          <p className="answer-detail answer-official">
            <span className="answer-detail-label">Official answer:</span>{" "}
            <strong>{officialAnswer}</strong>
          </p>
        )}

        <p className="answer-locked-note">
          Attempt locked for this song (1 attempt per song).
        </p>
      </div>
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = answerText.trim();
    if (!playerId) {
      setError("Set your display name to submit an answer.");
      return;
    }
    if (trimmed.length === 0) {
      setError("Please enter an answer before submitting.");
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
      });
      onSubmitted(songRank, trimmed, response);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setError(err.message);
        onRefreshCurrent();
      } else {
        setError(
          err instanceof Error ? err.message : "Could not submit your answer",
        );
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className="answer-form" onSubmit={(e) => void handleSubmit(e)}>
      <label className="field-label" htmlFor="quiz-answer-input">
        Your Answer ({points} {points === 1 ? "pt" : "pts"})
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
          placeholder="Type your answer…"
          autoComplete="off"
          disabled={submitting || !playerId}
        />
        <button
          type="submit"
          className="btn-primary answer-submit-btn"
          disabled={submitting || !playerId || answerText.trim().length === 0}
        >
          {submitting ? "Checking…" : "Submit"}
        </button>
      </div>
      <p className="answer-hint">One attempt per song — make it count!</p>
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
