-- Raw-SQL parts of §3.6 that Prisma cannot express.

-- ── CHECK constraints ───────────────────────────────────────────
ALTER TABLE "exam_access_rules"
  ADD CONSTRAINT "exam_access_rules_exactly_one_target"
  CHECK ((("tag_id" IS NULL)::int + ("user_id" IS NULL)::int) = 1);

ALTER TABLE "question_versions"
  ADD CONSTRAINT "question_versions_correct_label_chk"
  CHECK ("correct_label" IN ('A', 'B', 'C', 'D', 'E'));

ALTER TABLE "attempt_answers"
  ADD CONSTRAINT "attempt_answers_option_label_chk"
  CHECK ("option_label" IS NULL OR "option_label" IN ('A', 'B', 'C', 'D', 'E'));

ALTER TABLE "exams"
  ADD CONSTRAINT "exams_window_chk" CHECK ("window_end" > "window_start"),
  ADD CONSTRAINT "exams_duration_chk" CHECK ("duration_minutes" > 0),
  ADD CONSTRAINT "exams_makeup_parent_chk"
    CHECK (("kind" = 'MAKEUP') = ("parent_exam_id" IS NOT NULL));

ALTER TABLE "attempts"
  ADD CONSTRAINT "attempts_deadline_chk" CHECK ("deadline_at" >= "started_at");

ALTER TABLE "users"
  ADD CONSTRAINT "users_phone_e164_chk"
  CHECK ("phone_e164" IS NULL OR "phone_e164" ~ '^\+[1-9][0-9]{6,14}$');

-- ── Full-text search on question versions (Stage 2 fills plain_text) ──
CREATE INDEX "question_versions_plain_text_gin" ON "question_versions" USING GIN ("plain_text");

-- ── Transactional outbox (D5 / §3.3) ─────────────────────────────
-- Every INSERT/UPDATE/DELETE on a replicated table writes one sync_outbox row in the SAME
-- transaction (trigger ⇒ cannot be bypassed by raw SQL, rolls back with the business write).
-- The sync ingest endpoint (Stage 6) sets `SET LOCAL app.sync_ingest = 'on'` so replicated
-- writes are not echoed back to the peer.
-- Updates that only touch bookkeeping columns (updated_at, last_login_at) are not replicated.
CREATE OR REPLACE FUNCTION "sync_outbox_capture"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_entity text := TG_ARGV[0];
  v_id_col text := TG_ARGV[1];
  v_new jsonb;
  v_old jsonb;
BEGIN
  IF coalesce(current_setting('app.sync_ingest', true), '') = 'on' THEN
    RETURN NULL;
  END IF;

  IF TG_OP = 'DELETE' THEN
    v_old := to_jsonb(OLD);
    INSERT INTO "sync_outbox" ("entity", "entity_id", "op", "payload")
    VALUES (v_entity, (v_old ->> v_id_col)::uuid, 'DELETE', v_old);
    RETURN NULL;
  END IF;

  v_new := to_jsonb(NEW);
  IF TG_OP = 'UPDATE' THEN
    v_old := to_jsonb(OLD);
    IF (v_new - 'updated_at' - 'last_login_at') = (v_old - 'updated_at' - 'last_login_at') THEN
      RETURN NULL;
    END IF;
  END IF;

  INSERT INTO "sync_outbox" ("entity", "entity_id", "op", "payload")
  VALUES (v_entity, (v_new ->> v_id_col)::uuid, 'UPSERT', v_new);
  RETURN NULL;
END;
$$;

-- Stage 1 replicated entities (master data IR → INTL). Later stages add their tables
-- (question_versions, media, exams, sections, exam_questions, exam_access_rules, settings,
--  attempts for INTL-home users, …) with the same trigger.
CREATE TRIGGER "users_sync_outbox" AFTER INSERT OR UPDATE OR DELETE ON "users"
  FOR EACH ROW EXECUTE FUNCTION "sync_outbox_capture"('users', 'id');
CREATE TRIGGER "tags_sync_outbox" AFTER INSERT OR UPDATE OR DELETE ON "tags"
  FOR EACH ROW EXECUTE FUNCTION "sync_outbox_capture"('tags', 'id');
CREATE TRIGGER "user_tags_sync_outbox" AFTER INSERT OR UPDATE OR DELETE ON "user_tags"
  FOR EACH ROW EXECUTE FUNCTION "sync_outbox_capture"('user_tags', 'user_id');
CREATE TRIGGER "subjects_sync_outbox" AFTER INSERT OR UPDATE OR DELETE ON "subjects"
  FOR EACH ROW EXECUTE FUNCTION "sync_outbox_capture"('subjects', 'id');
