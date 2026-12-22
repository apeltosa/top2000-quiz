import type {
  CurrentSource,
  PublicSong,
  UpcomingSong,
} from "../../shared/types.ts";
import { formatSlotWindow } from "../utils/time.ts";
import { ProgressBar } from "./ProgressBar.tsx";

interface SongCardProps {
  song: PublicSong;
  upcomingSong: UpcomingSong | null;
  nowUtcSec: number;
  source?: CurrentSource;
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
      <section className="card" aria-label="Active song trivia">
        <div className="song-meta-row">
          <div className="song-meta-left">
            <span className="rank-pill">#{song.rank}</span>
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

        <ProgressBar elapsedSec={elapsedSec} durationSec={song.durationSec} />

        <div className="question-box">
          <p className="question-label">Trivia Question</p>
          <p className="question-text">{song.question}</p>
        </div>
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
