ALTER TABLE classrooms ADD COLUMN student_numbers INTEGER NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS classroom_students (
  room_code TEXT NOT NULL,
  student_number INTEGER NOT NULL CHECK(student_number BETWEEN 1 AND 25),
  token_hash TEXT NOT NULL,
  assignment_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY(room_code,student_number),
  UNIQUE(room_code,token_hash)
);
