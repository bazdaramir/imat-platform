-- Until the code moves to the topic tree (Stage 2B), every subject is mirrored as a root topic with the
-- same id, so `questions.topic_id` / `exam_sections.topic_id` (FK → topics) always have a target —
-- including subjects created after the CR-01 migration (fresh databases, seeds, imports).
CREATE OR REPLACE FUNCTION "mirror_subject_to_topic"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO "topics" ("id", "name", "path", "sort_order", "color", "created_at", "updated_at")
  VALUES (NEW."id", NEW."name", NEW."id"::text, NEW."sort_order", NEW."color", now(), now())
  ON CONFLICT ("id") DO UPDATE
    SET "name" = EXCLUDED."name", "sort_order" = EXCLUDED."sort_order", "color" = EXCLUDED."color",
        "updated_at" = now();
  RETURN NEW;
END; $$;

CREATE TRIGGER "subjects_mirror_topic" AFTER INSERT OR UPDATE ON "subjects"
  FOR EACH ROW EXECUTE FUNCTION "mirror_subject_to_topic"();

-- Backfill anything that slipped in between the CR-01 migration and this one.
INSERT INTO "topics" ("id", "name", "path", "sort_order", "color")
SELECT "id", "name", "id"::text, "sort_order", "color" FROM "subjects"
ON CONFLICT ("id") DO NOTHING;
