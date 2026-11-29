-- Client feedback (Nov 2026): public registration is closed (accounts are created by the exam team) ...
INSERT INTO "settings" ("key", "value", "updated_at") VALUES ('registration', '{"enabled": false}'::jsonb, now())
ON CONFLICT ("key") DO UPDATE SET "value" = "settings"."value" || '{"enabled": false}'::jsonb, "updated_at" = now();

-- ... and a revision counter per exam, so a question corrected while an exam runs reaches candidates already in it.
ALTER TABLE "exams" ADD COLUMN "content_rev" INTEGER NOT NULL DEFAULT 0;

-- Ranking export as PDF (optionally one university).
ALTER TYPE "ExportKind" ADD VALUE IF NOT EXISTS 'RANKING_PDF';
