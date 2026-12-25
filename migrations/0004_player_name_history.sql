CREATE TABLE player_name_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  old_name TEXT NOT NULL,
  new_name TEXT NOT NULL,
  changed_at INTEGER NOT NULL
);

CREATE INDEX idx_player_name_history_player
  ON player_name_history (player_id, changed_at DESC);
