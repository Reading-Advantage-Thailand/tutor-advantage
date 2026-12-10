ALTER TABLE "identity"."users"
  ADD COLUMN "tutor_approval_status" TEXT NOT NULL DEFAULT 'PENDING',
  ADD COLUMN "tutor_approved_at" TIMESTAMPTZ,
  ADD COLUMN "tutor_approved_by" UUID,
  ADD COLUMN "tutor_approval_comment" TEXT,
  ADD COLUMN "tutor_application" JSONB;

-- Backfill existing active tutors so current teachers are not disrupted.
UPDATE "identity"."users"
SET
  "tutor_approval_status" = 'APPROVED',
  "tutor_approved_at" = COALESCE("updated_at", "created_at", NOW())
WHERE "role" = 'TUTOR' AND "is_active" = true;

CREATE INDEX "users_role_tutor_approval_status_idx"
  ON "identity"."users" ("role", "tutor_approval_status");
