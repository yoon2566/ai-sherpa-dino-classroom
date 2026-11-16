-- 기존 번호·작품·인증 토큰을 보존하는 추가 전용 마이그레이션.
ALTER TABLE classroom_students ADD COLUMN browser_hash TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS classroom_students_one_browser ON classroom_students(room_code,browser_hash) WHERE browser_hash IS NOT NULL;
