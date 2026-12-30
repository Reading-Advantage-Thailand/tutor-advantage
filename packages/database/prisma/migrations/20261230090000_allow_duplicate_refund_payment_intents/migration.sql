-- Allow duplicate successful payments flagged for refund (DUPLICATE_REFUND_REQUIRED)
-- and fully refunded payments (REFUNDED) to coexist with the original active/successful
-- payment on the same enrollment or enrollment package, while still preventing more than
-- one active PENDING/SUCCESS/DISPUTED payment intent per target.

DROP INDEX IF EXISTS "finance_mlm"."payment_intents_active_enrollment_key";
CREATE UNIQUE INDEX "payment_intents_active_enrollment_key"
  ON "finance_mlm"."payment_intents" ("enrollment_id", "student_user_id")
  WHERE "enrollment_package_id" IS NULL
    AND "status" NOT IN ('FAILED', 'DUPLICATE_REFUND_REQUIRED', 'REFUNDED');

DROP INDEX IF EXISTS "finance_mlm"."payment_intents_active_package_key";
CREATE UNIQUE INDEX "payment_intents_active_package_key"
  ON "finance_mlm"."payment_intents" ("enrollment_id", "enrollment_package_id", "student_user_id")
  WHERE "enrollment_package_id" IS NOT NULL
    AND "status" NOT IN ('FAILED', 'DUPLICATE_REFUND_REQUIRED', 'REFUNDED');
