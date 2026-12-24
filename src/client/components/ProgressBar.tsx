import { useI18n } from "../i18n/context.tsx";
import { formatMmSs } from "../utils/time.ts";

interface ProgressBarProps {
  elapsedSec: number;
  durationSec: number;
}

export function ProgressBar({ elapsedSec, durationSec }: ProgressBarProps) {
  const { t } = useI18n();
  const safeDuration = Math.max(1, durationSec);
  const clampedElapsed = Math.max(0, Math.min(safeDuration, elapsedSec));
  const remainingSec = Math.max(0, safeDuration - clampedElapsed);
  const pct = (clampedElapsed / safeDuration) * 100;

  return (
    <div className="progress-wrap">
      <div
        className="progress-track"
        role="progressbar"
        aria-label={t.progress.ariaLabel}
        aria-valuemin={0}
        aria-valuemax={safeDuration}
        aria-valuenow={Math.floor(clampedElapsed)}
      >
        <div className="progress-fill" style={{ width: `${pct.toFixed(1)}%` }} />
        <span className="progress-filigree" aria-hidden="true" />
      </div>
      <div className="progress-labels">
        <span>{t.progress.elapsed(formatMmSs(clampedElapsed))}</span>
        <span>{t.progress.left(formatMmSs(remainingSec))}</span>
      </div>
    </div>
  );
}
