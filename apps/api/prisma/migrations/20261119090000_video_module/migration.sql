-- Stage 7 (CR-01 section 8): exam-analysis videos, HLS + AES-128, personal watermark.
ALTER TABLE "videos"
  ADD COLUMN "description" TEXT,
  ADD COLUMN "error" TEXT,
  ADD COLUMN "source_name" TEXT,
  ADD COLUMN "source_bytes" BIGINT,
  ADD COLUMN "published" BOOLEAN NOT NULL DEFAULT false;
