ALTER TABLE live_cache
  ADD COLUMN matched_at INTEGER;

UPDATE live_cache
  SET matched_at = fetched_at
  WHERE status = 'matched' AND matched_rank IS NOT NULL AND matched_at IS NULL;
