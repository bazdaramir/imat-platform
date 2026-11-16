-- Stage 3: exams.

-- Lifecycle job: find exams whose window opened/closed.
CREATE INDEX "exams_live_window_idx" ON "exams" ("status", "window_end") WHERE "deleted_at" IS NULL;

-- Rules are unique per (exam, tag) and (exam, user).
CREATE UNIQUE INDEX "exam_access_rules_exam_tag_key" ON "exam_access_rules" ("exam_id", "tag_id") WHERE "tag_id" IS NOT NULL;
CREATE UNIQUE INDEX "exam_access_rules_exam_user_key" ON "exam_access_rules" ("exam_id", "user_id") WHERE "user_id" IS NOT NULL;

-- Outbox capture: exams are master data replicated IR → INTL (§3.3).
CREATE TRIGGER "exam_templates_sync_outbox" AFTER INSERT OR UPDATE OR DELETE ON "exam_templates"
  FOR EACH ROW EXECUTE FUNCTION "sync_outbox_capture"('exam_templates', 'id');
CREATE TRIGGER "exams_sync_outbox" AFTER INSERT OR UPDATE OR DELETE ON "exams"
  FOR EACH ROW EXECUTE FUNCTION "sync_outbox_capture"('exams', 'id');
CREATE TRIGGER "exam_sections_sync_outbox" AFTER INSERT OR UPDATE OR DELETE ON "exam_sections"
  FOR EACH ROW EXECUTE FUNCTION "sync_outbox_capture"('exam_sections', 'id');
CREATE TRIGGER "exam_questions_sync_outbox" AFTER INSERT OR UPDATE OR DELETE ON "exam_questions"
  FOR EACH ROW EXECUTE FUNCTION "sync_outbox_capture"('exam_questions', 'id');
CREATE TRIGGER "exam_access_rules_sync_outbox" AFTER INSERT OR UPDATE OR DELETE ON "exam_access_rules"
  FOR EACH ROW EXECUTE FUNCTION "sync_outbox_capture"('exam_access_rules', 'id');
