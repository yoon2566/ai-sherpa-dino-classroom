-- Apply to the two classroom databases and the shared public artwork database.
-- Existing works start at zero because counts come from actual reaction rows.
CREATE TABLE IF NOT EXISTS board_work_hearts (
  work_id TEXT NOT NULL,
  client_hash TEXT NOT NULL,
  PRIMARY KEY (work_id,client_hash)
) WITHOUT ROWID;
