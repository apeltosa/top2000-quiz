import type {
  PlayerAttempt,
  PublicSong,
  SubmitAnswerResponse,
  UpcomingSong,
} from "../../shared/types.ts";
import { formatSlotWindow } from "../utils/time.ts";
import { AnswerPanel } from "./AnswerPanel.tsx";
import { ProgressBar } from "./ProgressBar.tsx";

interface SongCardProps {
  song: PublicSong;
  upcomingSong: UpcomingSong | null;
  nowUtcSec: number;
  playerId: string | null;
  attempt: PlayerAttempt | null;
  onAnswerSubmitted: (
    songRank: number,
    submittedText: string,
    response: SubmitAnswerResponse,
  ) => void;
  onRefreshCurrent: () => void;
}

export function SongCard({
  song,
  upcomingSong,
  nowUtcSec,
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

  return (
    <>
      <section className="card" aria-label="Active song trivia">
        <div className="song-meta-row">
          <span className="rank-pill">#{song.rank}</span>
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

        <AnswerPanel
          songRank={song.rank}
          points={song.points}
          playerId={playerId}
          attempt={attempt}
          officialAnswer={song.officialAnswer}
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
