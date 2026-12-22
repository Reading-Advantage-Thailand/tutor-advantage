-- Additive read indexes from docs/architecture/v2-platform-rfc.md (§3)
-- for /v1/student/learning-home, /v1/tutor/cockpit, and finance payment reads.
-- Uses transactional CREATE INDEX IF NOT EXISTS (compatible with Prisma
-- migrate deploy, idempotent if pre-built CONCURRENTLY in production, zero drift).

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ai_voice_sessions_student_status_created_idx"
  ON "learning"."ai_voice_sessions"("student_user_id", "status", "created_at");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "storytime_completions_user_completed_idx"
  ON "learning"."storytime_completions"("user_id", "completed_at");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "storytime_teaching_days_tutor_cycle_taught_week_idx"
  ON "learning"."storytime_teaching_days"("tutor_id", "cycle_id", "taught_at", "week");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "interactive_sessions_class_status_book_idx"
  ON "learning"."interactive_sessions"("class_id", "status", "book_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "classes_tutor_setup_required_idx"
  ON "learning"."classes"("tutor_user_id", "setup_required_at");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "payment_intents_student_status_idx"
  ON "finance_mlm"."payment_intents"("student_user_id", "status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "messages_conv_created_sender_idx"
  ON "learning"."messages"("conversation_id", "created_at", "sender_id");
