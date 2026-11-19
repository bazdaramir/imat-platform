-- Brings a DEMO / TEST database back to a small, sensible state: the 25 demo candidates and the staff accounts.
-- It removes the load-test users and every candidate created by the end-to-end tests, all exams and attempts,
-- the test registration plans and tags, and hides the test questions (soft delete, history is kept).
--   docker compose -f docker-compose.prod.yml exec -T postgres psql -U imat -d imat -v ON_ERROR_STOP=1 < ops/reset-demo-data.sql
-- NEVER run this on a database with real candidates: it deletes every candidate that is not in the list below.
-- (The list is the demo set of apps/api/src/seed-demo.ts; update both together.)
BEGIN;
CREATE TEMP TABLE doomed ON COMMIT DROP AS
  SELECT id FROM users
  WHERE role = 'CANDIDATE'
    AND username NOT IN ('sara.ahmadi', 'ali.ghasemi', 'maryam.zamani', 'reza.yazdani', 'zahra.asadi', 'amir.sadeghi', 'fatemeh.bagheri', 'hossein.mohammadi', 'niloofar.heidari', 'mohammad.hashemi', 'yasaman.kazemi', 'arman.akbari', 'parisa.parsa', 'behnam.karimi', 'mahsa.azizi', 'sina.farahani', 'elham.kamali', 'pouya.vahidi', 'negin.ebrahimi', 'dariush.tehrani', 'setareh.soltani', 'giulia.bianchi', 'deniz.yilmaz', 'arya.navabi', 'mani.ahmadi');

DELETE FROM attempts;
DELETE FROM exams;
DELETE FROM orders WHERE user_id IN (SELECT id FROM doomed);
DELETE FROM sessions WHERE user_id IN (SELECT id FROM doomed);
DELETE FROM users WHERE id IN (SELECT id FROM doomed);
DELETE FROM registration_plans WHERE title LIKE 'E2E plan%';
DELETE FROM tags WHERE name LIKE 'e2e%' OR name LIKE 'E2E%';
UPDATE questions SET deleted_at = now() WHERE deleted_at IS NULL;
COMMIT;
