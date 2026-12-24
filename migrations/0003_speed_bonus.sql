CREATE TABLE question_views (
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  song_rank INTEGER NOT NULL REFERENCES songs(rank) ON DELETE CASCADE,
  first_shown_at INTEGER NOT NULL,
  PRIMARY KEY (player_id, song_rank)
);

ALTER TABLE answers
  ADD COLUMN speed_bonus INTEGER NOT NULL DEFAULT 0 CHECK (speed_bonus IN (0, 1));
