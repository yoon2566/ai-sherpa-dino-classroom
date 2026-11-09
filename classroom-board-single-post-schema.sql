-- Dino 2 only. Preserve these reservations when a work or classroom is deleted.
-- A browser's room cookie owns at most one work; existing posts are unchanged.
CREATE TABLE IF NOT EXISTS classroom_board_owners (
  room_code TEXT NOT NULL,
  owner_hash TEXT NOT NULL,
  work_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (room_code,owner_hash)
);
CREATE INDEX IF NOT EXISTS classroom_board_owners_work ON classroom_board_owners(work_id);
