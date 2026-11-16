-- Optional timer; existing lessons stay unchanged until a teacher starts it.
ALTER TABLE classrooms ADD COLUMN screen_lock_at INTEGER;
