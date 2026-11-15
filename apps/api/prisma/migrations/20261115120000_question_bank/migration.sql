-- Stage 2: question bank.

-- Denormalized filter flags (A3: has-image / has-explanation).
ALTER TABLE "question_versions"
  ADD COLUMN "has_image" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "has_explanation" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX "questions_current_version_live_idx" ON "questions" ("current_version_id") WHERE "deleted_at" IS NULL;
CREATE INDEX "questions_updated_at_idx" ON "questions" ("updated_at");

-- Question versions are IMMUTABLE once written (§3.4): past exams keep the exact content they used.
-- Only the derived search column (plain_text) may be (re)computed.
CREATE OR REPLACE FUNCTION "question_versions_immutable"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."question_id" IS DISTINCT FROM OLD."question_id"
     OR NEW."version" IS DISTINCT FROM OLD."version"
     OR NEW."stem" IS DISTINCT FROM OLD."stem"
     OR NEW."options" IS DISTINCT FROM OLD."options"
     OR NEW."correct_label" IS DISTINCT FROM OLD."correct_label"
     OR NEW."explanation" IS DISTINCT FROM OLD."explanation"
     OR NEW."has_image" IS DISTINCT FROM OLD."has_image"
     OR NEW."has_explanation" IS DISTINCT FROM OLD."has_explanation"
     OR NEW."created_by" IS DISTINCT FROM OLD."created_by" THEN
    RAISE EXCEPTION 'question_versions rows are immutable (version %)', OLD."id"
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "question_versions_immutable" BEFORE UPDATE ON "question_versions"
  FOR EACH ROW EXECUTE FUNCTION "question_versions_immutable"();

-- Outbox capture for the Stage 2 master data (IR → INTL, §3.3).
CREATE TRIGGER "source_exams_sync_outbox" AFTER INSERT OR UPDATE OR DELETE ON "source_exams"
  FOR EACH ROW EXECUTE FUNCTION "sync_outbox_capture"('source_exams', 'id');
CREATE TRIGGER "questions_sync_outbox" AFTER INSERT OR UPDATE OR DELETE ON "questions"
  FOR EACH ROW EXECUTE FUNCTION "sync_outbox_capture"('questions', 'id');
CREATE TRIGGER "question_versions_sync_outbox" AFTER INSERT OR UPDATE OR DELETE ON "question_versions"
  FOR EACH ROW EXECUTE FUNCTION "sync_outbox_capture"('question_versions', 'id');
CREATE TRIGGER "question_tags_sync_outbox" AFTER INSERT OR UPDATE OR DELETE ON "question_tags"
  FOR EACH ROW EXECUTE FUNCTION "sync_outbox_capture"('question_tags', 'question_id');
CREATE TRIGGER "media_sync_outbox" AFTER INSERT OR UPDATE OR DELETE ON "media"
  FOR EACH ROW EXECUTE FUNCTION "sync_outbox_capture"('media', 'id');
