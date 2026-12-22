import type {
  CurrentSource,
  PlayerAttempt,
  PublicSong,
  SubmitAnswerResponse,
  UpcomingSong,
} from "../../shared/types.ts";
import { formatSlotWindow } from "../utils/time.ts";
import { AnswerPanel } from "./AnswerPanel.tsx";
import {
  CornerFlourishes,
  OrnamentalDivider,
  RankMedallion,
} from "./ArtNouveauFrames.tsx";
import { ProgressBar } from "./ProgressBar.tsx";

interface SongCardProps {
  song: PublicSong;
  upcomingSong: UpcomingSong | null;
  nowUtcSec: number;
  source?: CurrentSource;
  playerId: string | null;
  attempt: PlayerAttempt | null;
  onAnswerSubmitted: (
    songRank: number,
    submittedText: string,
    response: SubmitAnswerResponse,
  ) => void;
  onRefreshCurrent: () => void;
}

const SOURCE_LABELS: Record<CurrentSource, string> = {
  live: "Live · NPO Radio 2",
  schedule: "Schedule Estimate",
  preview: "Preview",
};

export function SongCard({
  song,
  upcomingSong,
  nowUtcSec,
  source = "schedule",
  playerId,
  attempt,
  onAnswerSubmitted,
  onRefreshCurrent,
}: SongCardProps) {
  const cetSlot = formatSlotWindow(
    song.slotStartUtc,
    song.slotEndUtc,
    "Europe/Amsterdam",
  );
  const localSlot = formatSlotWindow(song.slotStartUtc, song.slotEndUtc);
  const elapsedSec = nowUtcSec - song.estimatedStartUtc;
  const difficultyClass = `difficulty-badge difficulty-${song.difficulty.toLowerCase()}`;
  const sourceClass = `source-badge source-${source}`;

  return (
    <>
      <section className="card song-card" aria-label="Active song trivia">
        <CornerFlourishes variant="gold" />
        <div className="song-meta-row">
          <div className="song-meta-left">
            <RankMedallion rank={song.rank} />
            <span className={sourceClass} aria-label={`Sync source: ${SOURCE_LABELS[source]}`}>
              {source === "live" && <span className="source-dot" aria-hidden="true" />}
              {SOURCE_LABELS[source]}
            </span>
          </div>
          <span className={difficultyClass}>
            {song.difficulty} · {song.points}{" "}
            {song.points === 1 ? "pt" : "pts"}
          </span>
        </div>

        <h2 className="song-title">{song.title}</h2>
        <p className="song-artist">
          {song.artist} · <span className="song-year">{song.year}</span>
        </p>

        <div className="timezone-grid">
          <div className="timezone-box">
            <span className="timezone-label">Netherlands ({cetSlot.zoneName})</span>
            <span className="timezone-value">{cetSlot.label}</span>
          </div>
          <div className="timezone-box">
            <span className="timezone-label">Your Time ({localSlot.zoneName})</span>
            <span className="timezone-value">{localSlot.label}</span>
          </div>
        </div>

        {source === "preview" ? (
          <div className="progress-wrap progress-preview" aria-label="Preview mode — no live timer">
            <div className="progress-track">
              <div className="progress-fill" style={{ width: "100%" }} />
              <span className="progress-filigree" aria-hidden="true" />
            </div>
            <div className="progress-labels">
              <span>Preview Mode · Any Time</span>
            </div>
          </div>
        ) : (
          <ProgressBar elapsedSec={elapsedSec} durationSec={song.durationSec} />
        )}

        <OrnamentalDivider variant="gold" />

        <div className="question-box">
          <p className="question-label">Trivia Question</p>
          <p className="question-text">{song.question}</p>
        </div>

        <AnswerPanel
          songRank={song.rank}
          points={song.points}
          playerId={playerId}
          attempt={attempt}
          officialAnswer={song.officialAnswer}
          isDemo={source === "preview"}
          onSubmitted={onAnswerSubmitted}
          onRefreshCurrent={onRefreshCurrent}
        />
      </section>

      {upcomingSong && (
        <aside className="upcoming-teaser" aria-label="Up next">
          <p className="upcoming-label">Up Next</p>
          <p className="upcoming-title">
            #{upcomingSong.rank} — {upcomingSong.artist} · {upcomingSong.title}
          </p>
          <p className="upcoming-meta">
            {upcomingSong.year} · {upcomingSong.difficulty} ({upcomingSong.points}{" "}
            {upcomingSong.points === 1 ? "pt" : "pts"})
          </p>
        </aside>
      )}
    </>
  );
}
