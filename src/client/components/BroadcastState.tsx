import type { BroadcastStatus, UpcomingSong } from "../../shared/types.ts";
import { formatCountdown, formatSlotWindow } from "../utils/time.ts";
import {
  CornerFlourishes,
  OrnamentalDivider,
  RadioSalonIcon,
} from "./ArtNouveauFrames.tsx";

interface BroadcastStateProps {
  status: Exclude<BroadcastStatus, "playing">;
  nowUtcSec: number;
  nextEventUtc: number | null;
  upcomingSong: UpcomingSong | null;
  onEnterPreview?: () => void;
}

export function BroadcastState({
  status,
  nowUtcSec,
  nextEventUtc,
  upcomingSong,
  onEnterPreview,
}: BroadcastStateProps) {
  const remainingSec = nextEventUtc !== null ? nextEventUtc - nowUtcSec : null;

  if (status === "pre_broadcast") {
    const startWindow =
      nextEventUtc !== null
        ? formatSlotWindow(nextEventUtc, nextEventUtc + 3600, "Europe/Amsterdam")
        : null;
    const localStartWindow =
      nextEventUtc !== null
        ? formatSlotWindow(nextEventUtc, nextEventUtc + 3600)
        : null;

    return (
      <section className="card state-card" aria-label="Broadcast countdown">
        <CornerFlourishes variant="gold" />
        <RadioSalonIcon status="pre_broadcast" />
        <h2 className="state-heading">The Countdown Begins Soon</h2>
        <OrnamentalDivider variant="gold" className="state-divider" />
        <p className="state-copy">
          NPO Radio 2 Top 2000 kicks off on Christmas morning in the Netherlands.
          Gather your friends and get ready to play along live.
        </p>

        {remainingSec !== null && (
          <div className="countdown" aria-live="polite">
            {formatCountdown(remainingSec)}
          </div>
        )}

        {startWindow && localStartWindow && (
          <div className="timezone-grid">
            <div className="timezone-box">
              <span className="timezone-label">Starts ({startWindow.zoneName})</span>
              <span className="timezone-value">{startWindow.label}</span>
            </div>
            <div className="timezone-box">
              <span className="timezone-label">Your Time ({localStartWindow.zoneName})</span>
              <span className="timezone-value">{localStartWindow.label}</span>
            </div>
          </div>
        )}

        {upcomingSong && (
          <div className="upcoming-teaser">
            <p className="upcoming-label">Opening Song</p>
            <p className="upcoming-title">
              #{upcomingSong.rank} — {upcomingSong.artist} · {upcomingSong.title}
            </p>
            <p className="upcoming-meta">
              {upcomingSong.year} · {upcomingSong.difficulty} ({upcomingSong.points}{" "}
              {upcomingSong.points === 1 ? "pt" : "pts"})
            </p>
          </div>
        )}

        {onEnterPreview && (
          <div className="preview-cta-box">
            <p className="preview-cta-copy">
              Want to explore the playlist early? Jump to any rank from #2000 to #1
              with isolated demo scoring.
            </p>
            <button
              type="button"
              className="preview-cta-btn"
              onClick={onEnterPreview}
            >
              Try Preview Mode
            </button>
          </div>
        )}
      </section>
    );
  }

  if (status === "intermission") {
    return (
      <section className="card state-card" aria-label="Intermission">
        <CornerFlourishes variant="gold" />
        <RadioSalonIcon status="intermission" />
        <h2 className="state-heading">Short Radio Break</h2>
        <OrnamentalDivider variant="gold" className="state-divider" />
        <p className="state-copy">
          Between tracks on NPO Radio 2. The next trivia question appears
          automatically when the next song starts.
        </p>

        {remainingSec !== null && (
          <div className="countdown" aria-live="polite">
            {formatCountdown(remainingSec)}
          </div>
        )}

        {upcomingSong && (
          <div className="upcoming-teaser">
            <p className="upcoming-label">Up Next</p>
            <p className="upcoming-title">
              #{upcomingSong.rank} — {upcomingSong.artist} · {upcomingSong.title}
            </p>
            <p className="upcoming-meta">
              {upcomingSong.year} · {upcomingSong.difficulty} ({upcomingSong.points}{" "}
              {upcomingSong.points === 1 ? "pt" : "pts"})
            </p>
          </div>
        )}
      </section>
    );
  }

  return (
    <section className="card state-card" aria-label="Broadcast complete">
      <CornerFlourishes variant="burgundy" />
      <RadioSalonIcon status="post_broadcast" />
      <h2 className="state-heading">Gelukkig Nieuwjaar!</h2>
      <OrnamentalDivider variant="gold" className="state-divider" />
      <p className="state-copy">
        The 2026 NPO Radio 2 Top 2000 broadcast has concluded. Thanks for playing
        together across time zones — see you next December!
      </p>
    </section>
  );
}
