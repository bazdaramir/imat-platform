-- CR-01 schema (§11): option ids (3–7 options), topics tree, exam settings engine,
-- registration/payments, region overrides, attempt extras, video access. Data-preserving.

-- ── 1. Options with stable ids; correct_option_id replaces correct_label ──────────────
ALTER TABLE "question_versions" DISABLE TRIGGER "question_versions_immutable";
ALTER TABLE "question_versions" ADD COLUMN "correct_option_id" UUID;

UPDATE "question_versions" qv
SET "options" = s.opts, "correct_option_id" = s.cid
FROM (
  SELECT x.id,
         jsonb_agg(jsonb_build_object('id', x.oid, 'body', x.o -> 'body') ORDER BY x.ord) AS opts,
         (array_agg(x.oid::uuid) FILTER (WHERE x.o ->> 'label' = x.correct_label))[1] AS cid
  FROM (
    SELECT v.id, v.correct_label, t.o, t.ord, gen_random_uuid()::text AS oid
    FROM "question_versions" v, jsonb_array_elements(v."options") WITH ORDINALITY AS t(o, ord)
  ) x
  GROUP BY x.id
) s
WHERE qv.id = s.id;

ALTER TABLE "question_versions" ALTER COLUMN "correct_option_id" SET NOT NULL;
ALTER TABLE "question_versions" DROP CONSTRAINT "question_versions_correct_label_chk";
ALTER TABLE "question_versions" DROP COLUMN "correct_label";
ALTER TABLE "question_versions"
  ADD CONSTRAINT "question_versions_options_chk"
  CHECK (jsonb_typeof("options") = 'array' AND jsonb_array_length("options") BETWEEN 3 AND 7);

CREATE OR REPLACE FUNCTION "question_versions_immutable"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."question_id" IS DISTINCT FROM OLD."question_id"
     OR NEW."version" IS DISTINCT FROM OLD."version"
     OR NEW."stem" IS DISTINCT FROM OLD."stem"
     OR NEW."options" IS DISTINCT FROM OLD."options"
     OR NEW."correct_option_id" IS DISTINCT FROM OLD."correct_option_id"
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
ALTER TABLE "question_versions" ENABLE TRIGGER "question_versions_immutable";

ALTER TABLE "attempt_answers" DROP CONSTRAINT "attempt_answers_option_label_chk";
ALTER TABLE "attempt_answers" DROP COLUMN "option_label";
ALTER TABLE "attempt_answers" ADD COLUMN "option_id" UUID;

-- ── 2. Topics tree (subjects stay as mirrored roots; topic ids == subject ids) ───────
CREATE TABLE "topics" (
  "id" UUID NOT NULL,
  "parent_id" UUID,
  "name" TEXT NOT NULL,
  "path" TEXT NOT NULL,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "color" TEXT,
  "archived_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "topics_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "topics_parent_fkey" FOREIGN KEY ("parent_id") REFERENCES "topics"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "topics_parent_idx" ON "topics" ("parent_id");
CREATE INDEX "topics_path_idx" ON "topics" ("path" text_pattern_ops);

INSERT INTO "topics" ("id", "name", "path", "sort_order", "color")
SELECT "id", "name", "id"::text, "sort_order", "color" FROM "subjects";

ALTER TABLE "questions" ADD COLUMN "topic_id" UUID;
UPDATE "questions" SET "topic_id" = "subject_id";
ALTER TABLE "questions" ALTER COLUMN "topic_id" SET NOT NULL;
ALTER TABLE "questions" ADD CONSTRAINT "questions_topic_fkey" FOREIGN KEY ("topic_id") REFERENCES "topics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "questions_topic_idx" ON "questions" ("topic_id");

ALTER TABLE "exam_sections" ADD COLUMN "topic_id" UUID, ADD COLUMN "weight" DECIMAL(5,2) NOT NULL DEFAULT 1;
UPDATE "exam_sections" SET "topic_id" = "subject_id";
ALTER TABLE "exam_sections" ADD CONSTRAINT "exam_sections_topic_fkey" FOREIGN KEY ("topic_id") REFERENCES "topics"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Until the code moves fully to topics, keep topic_id mirrored from subject_id.
CREATE OR REPLACE FUNCTION "mirror_topic_from_subject"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."topic_id" IS NULL THEN NEW."topic_id" := NEW."subject_id"; END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER "questions_mirror_topic" BEFORE INSERT ON "questions" FOR EACH ROW EXECUTE FUNCTION "mirror_topic_from_subject"();
CREATE TRIGGER "exam_sections_mirror_topic" BEFORE INSERT ON "exam_sections" FOR EACH ROW EXECUTE FUNCTION "mirror_topic_from_subject"();

-- ── 3. Exam settings engine (kind/parent kept as legacy, see docs/CR-01-IMPACT.md) ───
CREATE TYPE "ResultsRelease" AS ENUM ('INSTANT_AFTER_SUBMIT', 'AT_SCHEDULED_TIME', 'MANUAL_BY_ADMIN');
CREATE TYPE "AnswerKeyRelease" AS ENUM ('WITH_RESULTS', 'AFTER_WINDOW_END', 'NEVER');
CREATE TYPE "ExamNavigation" AS ENUM ('FREE', 'FORWARD_ONLY');

ALTER TABLE "exams"
  ADD COLUMN "preset_code" TEXT,
  ADD COLUMN "settings" JSONB NOT NULL DEFAULT '{}',
  ADD COLUMN "results_release" "ResultsRelease" NOT NULL DEFAULT 'AT_SCHEDULED_TIME',
  ADD COLUMN "answer_key_release" "AnswerKeyRelease" NOT NULL DEFAULT 'WITH_RESULTS',
  ADD COLUMN "ranking_enabled" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "max_attempts" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "exclude_parent_participants" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "navigation" "ExamNavigation" NOT NULL DEFAULT 'FREE',
  ADD COLUMN "shuffle_questions" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "shuffle_options" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "results_published_at" TIMESTAMPTZ(3);
UPDATE "exams" SET "results_release" = 'INSTANT_AFTER_SUBMIT', "ranking_enabled" = false,
  "exclude_parent_participants" = true, "preset_code" = 'MAKEUP' WHERE "kind" = 'MAKEUP';
UPDATE "exams" SET "preset_code" = 'MCQ_NEGATIVE' WHERE "kind" = 'MAIN';
ALTER TABLE "exams" ADD CONSTRAINT "exams_max_attempts_chk" CHECK ("max_attempts" >= 1);

CREATE TABLE "exam_region_overrides" (
  "exam_id" UUID NOT NULL,
  "region" "Region" NOT NULL,
  "window_end_override" TIMESTAMPTZ(3) NOT NULL,
  "reason" TEXT NOT NULL,
  "created_by" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "exam_region_overrides_pkey" PRIMARY KEY ("exam_id", "region"),
  CONSTRAINT "exam_region_overrides_exam_fkey" FOREIGN KEY ("exam_id") REFERENCES "exams"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "exam_region_overrides_user_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

ALTER TABLE "attempts"
  ADD COLUMN "extra_minutes" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "attempt_no" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "option_orders" JSONB;

-- ── 4. Users / registration / payments ─────────────────────────────────────────────
ALTER TYPE "UserStatus" ADD VALUE IF NOT EXISTS 'PENDING_PAYMENT';
CREATE TYPE "NationalIdType" AS ENUM ('IR_NATIONAL', 'FOREIGN');
CREATE TYPE "RegistrationSource" AS ENUM ('ADMIN', 'SELF');
CREATE TYPE "PaymentMethod" AS ENUM ('CARD_TO_CARD', 'MANUAL_OTHER');
CREATE TYPE "OrderStatus" AS ENUM ('QUOTED', 'SUBMITTED', 'APPROVED', 'REJECTED', 'EXPIRED');
CREATE TYPE "RateKind" AS ENUM ('SELL', 'BUY', 'AVG');
CREATE TYPE "RateSource" AS ENUM ('BONBAST', 'MANUAL');

CREATE TABLE "universities" (
  "id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "country" TEXT,
  "city" TEXT,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "universities_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "users"
  ADD COLUMN "national_id_enc" BYTEA,
  ADD COLUMN "national_id_hmac" BYTEA,
  ADD COLUMN "national_id_type" "NationalIdType",
  ADD COLUMN "email" CITEXT,
  ADD COLUMN "university_id" UUID,
  ADD COLUMN "university_other" TEXT,
  ADD COLUMN "registration_source" "RegistrationSource" NOT NULL DEFAULT 'ADMIN';
CREATE UNIQUE INDEX "users_national_id_hmac_key" ON "users" ("national_id_hmac");
ALTER TABLE "users" ADD CONSTRAINT "users_university_fkey" FOREIGN KEY ("university_id") REFERENCES "universities"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "registration_plans" (
  "id" UUID NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT,
  "price_eur" DECIMAL(10,2) NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "sales_start" TIMESTAMPTZ(3),
  "sales_end" TIMESTAMPTZ(3),
  "grants_tag_ids" UUID[] NOT NULL DEFAULT '{}',
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "registration_plans_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "exchange_rates" (
  "id" UUID NOT NULL,
  "pair" TEXT NOT NULL DEFAULT 'EUR_IRR',
  "rate" DECIMAL(18,2) NOT NULL,
  "kind" "RateKind" NOT NULL DEFAULT 'SELL',
  "source" "RateSource" NOT NULL,
  "fetched_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "exchange_rates_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "exchange_rates_pair_fetched_idx" ON "exchange_rates" ("pair", "fetched_at" DESC);

CREATE TABLE "orders" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "plan_id" UUID NOT NULL,
  "payment_method" "PaymentMethod" NOT NULL DEFAULT 'CARD_TO_CARD',
  "price_eur" DECIMAL(10,2) NOT NULL,
  "eur_irr_rate" DECIMAL(18,2),
  "rate_source" TEXT,
  "rate_fetched_at" TIMESTAMPTZ(3),
  "amount_irr" BIGINT,
  "quote_expires_at" TIMESTAMPTZ(3) NOT NULL,
  "status" "OrderStatus" NOT NULL DEFAULT 'QUOTED',
  "payer_card_last4" CHAR(4),
  "bank_reference" TEXT,
  "paid_at" TIMESTAMPTZ(3),
  "amount_paid_irr" BIGINT,
  "receipt_media_id" UUID,
  "reviewed_by" UUID,
  "reviewed_at" TIMESTAMPTZ(3),
  "reject_reason" TEXT,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "orders_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "orders_user_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "orders_plan_fkey" FOREIGN KEY ("plan_id") REFERENCES "registration_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "orders_receipt_fkey" FOREIGN KEY ("receipt_media_id") REFERENCES "media"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "orders_reviewer_fkey" FOREIGN KEY ("reviewed_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "orders_status_idx" ON "orders" ("status", "created_at");
CREATE INDEX "orders_user_idx" ON "orders" ("user_id");
CREATE INDEX "orders_bank_reference_idx" ON "orders" ("bank_reference");

-- ── 5. Video access (Stage 7 tables created now) ──────────────────────────────────
ALTER TABLE "videos"
  ADD COLUMN "access_exam_id" UUID,
  ADD COLUMN "access_tag_ids" UUID[] NOT NULL DEFAULT '{}',
  ADD COLUMN "watermark_template" TEXT;
ALTER TABLE "videos" ADD CONSTRAINT "videos_access_exam_fkey" FOREIGN KEY ("access_exam_id") REFERENCES "exams"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ── 6. Outbox capture for new master data (IR → INTL). Orders/payments stay IR-only. ─
CREATE TRIGGER "topics_sync_outbox" AFTER INSERT OR UPDATE OR DELETE ON "topics"
  FOR EACH ROW EXECUTE FUNCTION "sync_outbox_capture"('topics', 'id');
CREATE TRIGGER "universities_sync_outbox" AFTER INSERT OR UPDATE OR DELETE ON "universities"
  FOR EACH ROW EXECUTE FUNCTION "sync_outbox_capture"('universities', 'id');
CREATE TRIGGER "registration_plans_sync_outbox" AFTER INSERT OR UPDATE OR DELETE ON "registration_plans"
  FOR EACH ROW EXECUTE FUNCTION "sync_outbox_capture"('registration_plans', 'id');
CREATE TRIGGER "exam_region_overrides_sync_outbox" AFTER INSERT OR UPDATE OR DELETE ON "exam_region_overrides"
  FOR EACH ROW EXECUTE FUNCTION "sync_outbox_capture"('exam_region_overrides', 'exam_id');
