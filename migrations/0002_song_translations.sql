CREATE TABLE song_translations (
  song_rank INTEGER NOT NULL,
  lang TEXT NOT NULL CHECK (lang IN ('nl')),
  question TEXT NOT NULL,
  answer TEXT NOT NULL,
  translated_at INTEGER NOT NULL,
  PRIMARY KEY (song_rank, lang)
);
