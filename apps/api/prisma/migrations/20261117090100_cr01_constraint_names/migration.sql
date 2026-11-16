-- Cosmetic: align constraint names with Prisma defaults (no data change).
ALTER TABLE "topics" DROP CONSTRAINT "topics_parent_fkey";
-- RenameForeignKey
ALTER TABLE "exam_region_overrides" RENAME CONSTRAINT "exam_region_overrides_exam_fkey" TO "exam_region_overrides_exam_id_fkey";
-- RenameForeignKey
ALTER TABLE "exam_region_overrides" RENAME CONSTRAINT "exam_region_overrides_user_fkey" TO "exam_region_overrides_created_by_fkey";
-- RenameForeignKey
ALTER TABLE "exam_sections" RENAME CONSTRAINT "exam_sections_topic_fkey" TO "exam_sections_topic_id_fkey";
-- RenameForeignKey
ALTER TABLE "orders" RENAME CONSTRAINT "orders_plan_fkey" TO "orders_plan_id_fkey";
-- RenameForeignKey
ALTER TABLE "orders" RENAME CONSTRAINT "orders_receipt_fkey" TO "orders_receipt_media_id_fkey";
-- RenameForeignKey
ALTER TABLE "orders" RENAME CONSTRAINT "orders_reviewer_fkey" TO "orders_reviewed_by_fkey";
-- RenameForeignKey
ALTER TABLE "orders" RENAME CONSTRAINT "orders_user_fkey" TO "orders_user_id_fkey";
-- RenameForeignKey
ALTER TABLE "questions" RENAME CONSTRAINT "questions_topic_fkey" TO "questions_topic_id_fkey";
-- RenameForeignKey
ALTER TABLE "users" RENAME CONSTRAINT "users_university_fkey" TO "users_university_id_fkey";
-- RenameForeignKey
ALTER TABLE "videos" RENAME CONSTRAINT "videos_access_exam_fkey" TO "videos_access_exam_id_fkey";
-- AddForeignKey
ALTER TABLE "topics" ADD CONSTRAINT "topics_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "topics"("id") ON DELETE SET NULL ON UPDATE CASCADE;
-- RenameIndex
ALTER INDEX "orders_status_idx" RENAME TO "orders_status_created_at_idx";
-- RenameIndex
ALTER INDEX "orders_user_idx" RENAME TO "orders_user_id_idx";
-- RenameIndex
ALTER INDEX "questions_topic_idx" RENAME TO "questions_topic_id_idx";
-- RenameIndex
ALTER INDEX "topics_parent_idx" RENAME TO "topics_parent_id_idx";
