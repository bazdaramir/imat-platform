-- Stage 2B (CR-01 §4): the topic tree becomes the source of truth.
-- questions.topic_id / exam_sections.topic_id are written by the code from now on; the legacy
-- subject_id columns stay (nullable) for old data and for exam templates that refer to subject codes.
DROP TRIGGER IF EXISTS "questions_mirror_topic" ON "questions";
DROP TRIGGER IF EXISTS "exam_sections_mirror_topic" ON "exam_sections";
DROP FUNCTION IF EXISTS "mirror_topic_from_subject"();

ALTER TABLE "questions" ALTER COLUMN "subject_id" DROP NOT NULL;
ALTER TABLE "exam_sections" ALTER COLUMN "subject_id" DROP NOT NULL;

-- Parents may arrive after children when the other server copies the tree.
ALTER TABLE "topics" DROP CONSTRAINT "topics_parent_id_fkey";
ALTER TABLE "topics" ADD CONSTRAINT "topics_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "topics"("id")
  ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY DEFERRED;

-- A topic can never be its own ancestor: the path always ends with the topic's own id.
ALTER TABLE "topics" ADD CONSTRAINT "topics_path_chk" CHECK (right("path", 36) = "id"::text);

-- The subjects table only feeds new topics from now on (seed, exam templates); renaming a topic in the
-- tree must never be undone by a later subject update.
DROP TRIGGER IF EXISTS "subjects_mirror_topic" ON "subjects";
CREATE TRIGGER "subjects_mirror_topic" AFTER INSERT ON "subjects"
  FOR EACH ROW EXECUTE FUNCTION "mirror_subject_to_topic"();
