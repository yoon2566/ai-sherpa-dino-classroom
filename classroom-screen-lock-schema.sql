-- Apply once to the existing Dino 2 classroom database before deploying this change.
ALTER TABLE classrooms ADD COLUMN screen_locked INTEGER NOT NULL DEFAULT 0 CHECK (screen_locked IN (0,1));
