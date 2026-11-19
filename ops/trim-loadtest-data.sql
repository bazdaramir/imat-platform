-- Removes what the load test (loadtest/, pnpm loadtest:seed) created: the "lt.*" candidates, their sessions and
-- attempts, the LOADTEST exam(s) and the load-test questions. Nothing else is touched.
--   docker compose -f docker-compose.prod.yml exec -T postgres psql -U imat -d imat -v ON_ERROR_STOP=1 < ops/trim-loadtest-data.sql
-- Run it on a throw-away / staging database only; it deletes data.
BEGIN;
DELETE FROM attempts
  WHERE user_id IN (SELECT id FROM users WHERE username LIKE 'lt.%')
     OR exam_id IN (SELECT id FROM exams WHERE title LIKE 'LOADTEST%');
DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE username LIKE 'lt.%');
DELETE FROM users WHERE username LIKE 'lt.%';
DELETE FROM exams WHERE title LIKE 'LOADTEST%';
UPDATE questions SET deleted_at = now()
  WHERE deleted_at IS NULL
    AND current_version_id IN (SELECT id FROM question_versions WHERE options::text LIKE '%load-test question%');
COMMIT;
