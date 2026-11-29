-- CR-03: Telegram username on accounts, problem reports, a first set of university tags.
ALTER TABLE "users" ADD COLUMN "telegram_username" TEXT;

CREATE TYPE "ReportStatus" AS ENUM ('OPEN', 'ANSWERED', 'CLOSED');

CREATE TABLE "problem_reports" (
  "id" UUID NOT NULL,
  "exam_id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "question_number" INTEGER NOT NULL,
  "message" TEXT NOT NULL,
  "status" "ReportStatus" NOT NULL DEFAULT 'OPEN',
  "reply" TEXT,
  "replied_by" UUID,
  "replied_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "problem_reports_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "problem_reports_status_created_at_idx" ON "problem_reports" ("status", "created_at");
CREATE INDEX "problem_reports_user_id_exam_id_idx" ON "problem_reports" ("user_id", "exam_id");
ALTER TABLE "problem_reports" ADD CONSTRAINT "problem_reports_exam_id_fkey" FOREIGN KEY ("exam_id") REFERENCES "exams" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "problem_reports" ADD CONSTRAINT "problem_reports_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- University tags the team can extend in the admin panel (CR-03 §4.1).
INSERT INTO "tags" ("id", "name", "description", "updated_at")
SELECT gen_random_uuid(), v.name, 'University', now()
FROM (VALUES ('Bologna'), ('Milan (Statale)'), ('Federico II'), ('Pavia'), ('Turin')) AS v(name)
ON CONFLICT ("name") DO NOTHING;
