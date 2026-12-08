-- Student Solo Arcade and Smart Review mastery (2026-11-23).
--  * solo_game_progress: one row per (student_user_id, article_id, game_id)
--    tracking personal best score (0..10), play count, and recent missed terms.
--  * study_term_mastery: one row per (student_user_id, article_id, term_key)
--    tracking Smart Review mastery state (NEEDS_REVIEW | LEARNING | MASTERED).

-- CreateTable
CREATE TABLE "learning"."solo_game_progress" (
    "progress_id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "student_user_id" UUID NOT NULL,
    "article_id" TEXT NOT NULL,
    "game_id" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "best_score" INTEGER NOT NULL DEFAULT 0,
    "best_correct" INTEGER NOT NULL DEFAULT 0,
    "best_total" INTEGER NOT NULL DEFAULT 0,
    "best_duration_ms" INTEGER NOT NULL DEFAULT 0,
    "last_score" INTEGER NOT NULL DEFAULT 0,
    "play_count" INTEGER NOT NULL DEFAULT 1,
    "missed_terms" JSONB,
    "last_played_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "solo_game_progress_pkey" PRIMARY KEY ("progress_id"),
    CONSTRAINT "solo_game_progress_category_check" CHECK ("category" IN ('vocabulary', 'sentence')),
    CONSTRAINT "solo_game_progress_score_check" CHECK ("best_score" >= 0 AND "best_score" <= 10 AND "last_score" >= 0 AND "last_score" <= 10)
);

-- CreateTable
CREATE TABLE "learning"."study_term_mastery" (
    "mastery_id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "student_user_id" UUID NOT NULL,
    "article_id" TEXT NOT NULL,
    "term_key" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'VOCAB',
    "status" TEXT NOT NULL DEFAULT 'NEEDS_REVIEW',
    "correct_streak" INTEGER NOT NULL DEFAULT 0,
    "review_count" INTEGER NOT NULL DEFAULT 0,
    "last_reviewed_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "study_term_mastery_pkey" PRIMARY KEY ("mastery_id"),
    CONSTRAINT "study_term_mastery_kind_check" CHECK ("kind" IN ('VOCAB', 'SENTENCE')),
    CONSTRAINT "study_term_mastery_status_check" CHECK ("status" IN ('NEEDS_REVIEW', 'LEARNING', 'MASTERED'))
);

-- CreateIndex
CREATE INDEX "solo_game_progress_student_user_id_article_id_idx" ON "learning"."solo_game_progress"("student_user_id", "article_id");

-- CreateIndex
CREATE UNIQUE INDEX "solo_game_progress_student_user_id_article_id_game_id_key" ON "learning"."solo_game_progress"("student_user_id", "article_id", "game_id");

-- CreateIndex
CREATE INDEX "study_term_mastery_student_user_id_article_id_status_idx" ON "learning"."study_term_mastery"("student_user_id", "article_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "study_term_mastery_student_user_id_article_id_term_key_key" ON "learning"."study_term_mastery"("student_user_id", "article_id", "term_key");

-- AddForeignKey
ALTER TABLE "learning"."solo_game_progress" ADD CONSTRAINT "solo_game_progress_student_user_id_fkey" FOREIGN KEY ("student_user_id") REFERENCES "identity"."users"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "learning"."study_term_mastery" ADD CONSTRAINT "study_term_mastery_student_user_id_fkey" FOREIGN KEY ("student_user_id") REFERENCES "identity"."users"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;
