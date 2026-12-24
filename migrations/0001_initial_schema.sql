CREATE TABLE songs (
  rank INTEGER PRIMARY KEY,
  artist TEXT NOT NULL,
  title TEXT NOT NULL,
  year INTEGER NOT NULL,
  date_cet TEXT NOT NULL,
  time_slot_cet TEXT NOT NULL,
  date_eet TEXT NOT NULL,
  time_slot_eet TEXT NOT NULL,
  slot_start_utc INTEGER NOT NULL,
  slot_end_utc INTEGER NOT NULL,
  duration_sec INTEGER NOT NULL,
  estimated_start_utc INTEGER NOT NULL,
  estimated_end_utc INTEGER NOT NULL,
  difficulty TEXT NOT NULL CHECK (difficulty IN ('Easy', 'Medium', 'Hard')),
  points INTEGER NOT NULL CHECK (points IN (1, 2, 3)),
  question TEXT NOT NULL,
  answer TEXT NOT NULL
);

CREATE INDEX idx_songs_estimated_window
  ON songs (estimated_start_utc, estimated_end_utc);

CREATE INDEX idx_songs_slot_rank
  ON songs (slot_start_utc, rank DESC);

CREATE TABLE players (
  id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE answers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  player_id TEXT NOT NULL REFERENCES players(id),
  song_rank INTEGER NOT NULL REFERENCES songs(rank),
  submitted_text TEXT NOT NULL,
  is_correct INTEGER NOT NULL CHECK (is_correct IN (0, 1)),
  points_awarded INTEGER NOT NULL DEFAULT 0,
  match_method TEXT NOT NULL,
  is_demo INTEGER NOT NULL DEFAULT 0 CHECK (is_demo IN (0, 1)),
  submitted_at INTEGER NOT NULL,
  UNIQUE (player_id, song_rank, is_demo)
);

CREATE INDEX idx_answers_leaderboard
  ON answers (is_demo, is_correct, player_id);

CREATE TABLE live_cache (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  fetched_at INTEGER NOT NULL,
  raw_artist TEXT,
  raw_title TEXT,
  matched_rank INTEGER REFERENCES songs(rank),
  status TEXT NOT NULL
);
