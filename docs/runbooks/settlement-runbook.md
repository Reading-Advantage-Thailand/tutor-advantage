# Runbook: Monthly Settlement

**Service:** `finance-mlm-service`  
**Owner:** Finance / Engineering  
**Audience:** On-call engineer, Finance Admin (`ADMIN`), Finance Checker (`FINANCE_CHECKER`)

---

## Automation Status & Overview

> **Production status:** The automated monthly Cloud Scheduler job (`ta-monthly-settlement-draft`) is **repo-ready and opt-in** via `INCLUDE_SETTLEMENT_CRON=1 infra/cloud-scheduler/apply-scheduler.sh`, but is **not yet applied to live GCP production**. Until Finance/Owner sign-off, monthly settlement drafts are still triggered manually by an `ADMIN` on the 1st of the month (ICT).

When enabled, on the **1st of each month at 00:05 ICT (`Asia/Bangkok`, `5 0 1 * *`)**, Google Cloud Scheduler calls `POST /v1/internal/settlement/auto-run` on `finance-mlm-service` with `X-Internal-Key` (from Secret Manager `ta-internal_api_key`).

**Hard safety guarantees:**
- `auto-run` **only creates** (or refreshes `ADJUSTMENT_PENDING` / `REJECTED` into) a **`DRAFT`** settlement run for the previous ICT calendar month (`createdBy = "SYSTEM_SCHEDULER"`, audited as `PREVIEW`).
- `auto-run` **never submits and never approves** a settlement run. Human Makers-Checkers (`ADMIN` submits `DRAFT` → `SUBMITTED`; `FINANCE_CHECKER` approves `SUBMITTED` → `APPROVED`) remains strictly enforced.
- `auto-run` is **idempotent**: if a `DRAFT`, `SUBMITTED`, `APPROVED`, `APPROVING`, or `REFRESHING` run already exists (including on concurrent scheduler retries), it responds `200 { skipped: true }`.

---

## Normal Monthly Flow

```
00:05 ICT, 1st of month (opt-in Cloud Scheduler: ta-monthly-settlement-draft)
  OR manual ADMIN preview in admin-console (POST /v1/settlements/preview; 1st of month ICT in prod)
  │
  ▼
POST /v1/internal/settlement/auto-run  (X-Internal-Key: <INTERNAL_API_KEY>)
  │ – timing-safe key check (fails closed if INTERNAL_API_KEY unset)
  │ – computes previous calendar month in pure Asia/Bangkok (ICT, UTC+7) math
  │ – skips with 200 { skipped: true } if run already exists (except ADJUSTMENT_PENDING / REJECTED)
  │
  ▼
SettlementService.previewSettlement(prevMonth, "SYSTEM_SCHEDULER")
  │ – selects SUCCESS PaymentIntents with commissionSettlementRunId IS NULL
  │   whose paidAt has cleared its chargeback hold by end of periodMonth (ICT):
  │     • Card / other methods: 60 days (PAYOUT_HOLD_DAYS_CARD)
  │     • PromptPay & DISCOUNT_CODE: 7 days (PAYOUT_HOLD_DAYS_OTHER)
  │   (net volume = amountMinor - refundedAmountMinor)
  │ – maps payments → earningTutorUserId (fallback: Enrollment → Class.tutorUserId)
  │ – applies APPROVED Adjustments for periodMonth (and deducts refund adjustment volume)
  │ – calculates bottom-up GV & continuous differential MLM commission in integer satang (BigInt)
  │ – compresses inactive tutors; requires PV > 0 for downline overrides
  │ – blocks payouts (0 net) for unverified tutors or expired/missing passport/work permit;
  │   holds tutors with open HIGH/CRITICAL fraud flags (HELD_FRAUD_REVIEW)
  │ – badge cash bonuses are disabled (BADGE_CASH_BONUS_ENABLED = false → badgeBonusMinor = 0)
  │ – deducts WHT on ALL positive non-held payouts (no 1,000 THB minimum threshold;
  │   half-up integer satang rounding):
  │     • RESIDENT: 3% (Form 50 Tawi / 50TAWI-*)
  │     • NON_RESIDENT: 15% (PND.54 / PND54-*)
  │ – persists SettlementRun (status=DRAFT) + PayoutLines atomically & logs PREVIEW AuditEvent
  │
  ▼
Finance Admin (ADMIN) reviews in admin-console → /settlements/<snapshotId>
  │ – verifies gross volumes, payout rates, adjustments, WHT residency rates, recipient snapshots
  │ – exports CSV (GET /v1/settlements/:snapshotId/export) for spot-check
  │ – if inputs changed (freshness = stale), recalculates in place:
  │   POST /v1/settlements/:snapshotId/refresh
  │ – submits DRAFT for Checker review (mandatory step):
  │   POST /v1/settlements/:snapshotId/submit  → status = SUBMITTED
  │   (refuses 0-line runs SETTLEMENT_EMPTY and stale runs SETTLEMENT_STALE)
  │   (or cancels DRAFT via POST /v1/settlements/:snapshotId/reject)
  │
  ▼
Finance Checker (FINANCE_CHECKER) reviews & approves SUBMITTED run
  │ POST /v1/settlements/:snapshotId/approve  (or /reject with optional { reason })
  │ – enforces FINANCE_CHECKER role & status=SUBMITTED (Makers-Checkers)
  │ – blocks if any PENDING adjustment exists for the period (PENDING_ADJUSTMENTS_EXIST)
  │ – re-checks non-empty & freshness (SETTLEMENT_STALE) + tutor eligibility,
  │   passport/work-permit validity, payoutIdentityVersion & Omise recipient snapshot
  │ – sets status=APPROVED, stamps commissionSettlementRunId on paid PaymentIntents
  │ – carries forward negative (clawback) & HELD_FRAUD_REVIEW balances to next ICT month
  │ – upserts PayoutDocuments (50TAWI-* for RESIDENT, PND54-* for NON_RESIDENT)
  │ – automatically creates Omise Transfers for positive net lines when Omise is configured
  │   (if unconfigured or a line fails, retry via POST .../lines/:payoutLineId/transfer)
  │
  ▼
Post-approval filings & reconciliation
  │ – ADMIN exports PND.54 working CSV for NON_RESIDENT lines (GET /v1/settlements/:snapshotId/pnd54)
  │ – Monitor Omise transfer webhooks / sync transfer status as needed
```

---

## Opt-in Production Activation (Cloud Scheduler)

`ta-monthly-settlement-draft` is intentionally opt-in in `infra/cloud-scheduler/apply-scheduler.sh` so routine scheduler updates do not activate automated settlement without explicit Finance/Owner approval.

```bash
# 1. Preview generated JSON payloads (no GCP changes; reads no secrets)
DRY_RUN=1 INCLUDE_SETTLEMENT_CRON=1 infra/cloud-scheduler/apply-scheduler.sh

# 2. Apply to reading-advantage (asia-southeast1) after Finance/Owner sign-off
INCLUDE_SETTLEMENT_CRON=1 infra/cloud-scheduler/apply-scheduler.sh
```

Because the job name starts with `ta-`, it is automatically covered by:
- Cloud Monitoring alert policy **`TA: Cloud Scheduler job failed`** (`resource.labels.job_id=~"^ta-"`, see `monitoring-alerts.md`).
- Disaster recovery pause filter (`name~/jobs/ta-`, see `backup-and-recovery.md`).

To pause or disable it later:
```bash
gcloud scheduler jobs pause ta-monthly-settlement-draft \
  --location=asia-southeast1 --project=reading-advantage
```

---

## Trigger Conditions for Manual Intervention

| Symptom | Likely cause |
|---|---|
| No settlement run created by 01:00 ICT (once scheduler is enabled) | `ta-monthly-settlement-draft` paused/failed, `401` key mismatch, or `finance-mlm-service` unhealthy |
| Auto-run returns `200 { skipped: true }` | Expected idempotent result — a `DRAFT`, `SUBMITTED`, `APPROVED`, `APPROVING`, or `REFRESHING` run already exists for the period |
| `totalPayoutSatang` is 0 or unexpectedly low | Payments have not cleared chargeback hold maturity (`paidAt`: 60d card / 7d PromptPay & `DISCOUNT_CODE`), were already stamped by an approved run, or tutors are unverified / held |
| A tutor is missing from payout lines | No matured `SUCCESS` payments, tutor inactive, or no positive volume/adjustment activity |
| Submit/Approve returns `409 SETTLEMENT_STALE` | Adjustments, refunds, or tutor verification/bank/document status changed after calculation — run `POST /v1/settlements/:snapshotId/refresh` |
| Approve returns `409 PENDING_ADJUSTMENTS_EXIST` | Pending adjustments exist for `periodMonth` — approve or reject them first, then refresh if needed |
| Approve returns `409 PAYOUT_IDENTITY_CHANGED` / `PAYOUT_ELIGIBILITY_CHANGED` | Tutor's Omise recipient, `payoutIdentityVersion`, KYC, or passport/work-permit expiry changed after preview — refresh and re-submit |

---

## Step 1 — Check if the Scheduler fired

```bash
# In GCP Console → Cloud Scheduler → ta-monthly-settlement-draft
# Status column should show "Success" at ~00:05 ICT on the 1st

# Or via CLI:
gcloud scheduler jobs describe ta-monthly-settlement-draft \
  --location=asia-southeast1 \
  --project=reading-advantage \
  --format="value(state,lastAttemptTime,status)"
```

Expected (when enabled): `state = ENABLED`, `lastAttemptTime` on the 1st at ~00:05 ICT, `status` code 0 / empty error.

---

## Step 2 — Check if the run exists in the DB

```sql
-- Connect to Cloud SQL via cloud-sql-proxy
SELECT settlement_run_id, period_month, status, created_at, created_by, approved_by, approved_at
FROM finance_mlm.settlement_runs
WHERE period_month = '2026-05'   -- ← replace with target month
ORDER BY created_at DESC
LIMIT 5;
```

| Status in DB | Meaning & Action |
|---|---|
| `DRAFT` | Normal — proceed to Finance Admin review & `submit` (auto-run skips with `200 { skipped: true }`) |
| `SUBMITTED` | Waiting for `FINANCE_CHECKER` approval (auto-run skips with `200 { skipped: true }`) |
| `APPROVED` | Already finalized (auto-run skips with `200 { skipped: true }`) |
| `ADJUSTMENT_PENDING` | Holder run created by a refund/carry-forward adjustment — auto-run (or `refresh` / `preview`) refreshes it in place into `DRAFT` |
| `REJECTED` | Previously rejected — fix underlying adjustments, then re-trigger via Step 4 or `POST /v1/settlements/:snapshotId/refresh` (refreshes in place into `DRAFT`) |
| `APPROVING` / `REFRESHING` | In-flight transition — wait and check `finance-mlm-service` logs (auto-run skips) |
| No row | Trigger manually (Step 4) |

---

## Step 3 — Check finance-mlm-service health

```bash
# Cloud Run
gcloud run services describe finance-mlm-service \
  --region=asia-southeast1 \
  --project=reading-advantage \
  --format="value(status.conditions[0].type, status.conditions[0].status)"

# Logs
gcloud logging read \
  'resource.type="cloud_run_revision" AND resource.labels.service_name="finance-mlm-service"
   AND severity>=ERROR AND timestamp>="2026-05-01T00:00:00Z"' \
  --project=reading-advantage \
  --limit=20 --format=json | jq '.[].jsonPayload'
```

---

## Step 4 — Trigger draft creation manually

```bash
# Read INTERNAL_API_KEY from Secret Manager without pasting it into shell history
URL="$(gcloud run services describe finance-mlm-service --region=asia-southeast1 --project=reading-advantage --format='value(status.url)')"
KEY="$(gcloud secrets versions access latest --secret=ta-internal_api_key --project=reading-advantage)"

curl -sS -X POST "${URL}/v1/internal/settlement/auto-run" \
  -H "X-Internal-Key: ${KEY}" \
  -H "Content-Type: application/json" \
  -d '{}'
unset KEY
```

Expected response when creating (or refreshing `ADJUSTMENT_PENDING`/`REJECTED`) into `DRAFT` (HTTP `201`):
```json
{
  "message": "Settlement preview created successfully",
  "periodMonth": "2026-05",
  "settlementRunId": "...",
  "status": "DRAFT",
  "skipped": false
}
```

Expected response when a `DRAFT`/`SUBMITTED`/`APPROVED` run already exists (idempotent HTTP `200`):
```json
{
  "message": "Settlement run already exists for this period — skipped",
  "periodMonth": "2026-05",
  "settlementRunId": "...",
  "status": "DRAFT",
  "skipped": true
}
```

---

## Step 5 — Refresh, Submit, Approve, Reject & Transfers

Prefer the **admin-console** UI (`/settlements/<snapshotId>`). Equivalent API calls:

```bash
# 1. Refresh a DRAFT / ADJUSTMENT_PENDING / REJECTED (or stale SUBMITTED) run in place (ADMIN)
curl -X POST https://<SERVICE_URL>/v1/settlements/<snapshotId>/refresh \
  -H "Authorization: Bearer <ADMIN_JWT>"

# 2. Submit DRAFT for review → SUBMITTED (ADMIN — mandatory before approval)
curl -X POST https://<SERVICE_URL>/v1/settlements/<snapshotId>/submit \
  -H "Authorization: Bearer <ADMIN_JWT>"

# 3. Approve SUBMITTED run → APPROVED + WHT docs + Omise transfers (FINANCE_CHECKER only)
curl -X POST https://<SERVICE_URL>/v1/settlements/<snapshotId>/approve \
  -H "Authorization: Bearer <CHECKER_JWT>"

# 4a. Cancel a DRAFT (ADMIN) or reject a SUBMITTED run (FINANCE_CHECKER)
curl -X POST https://<SERVICE_URL>/v1/settlements/<snapshotId>/reject \
  -H "Authorization: Bearer <ADMIN_OR_CHECKER_JWT>" \
  -H "Content-Type: application/json" \
  -d '{"reason":"Correction needed before payout"}'

# 5. Retry a failed/unsent Omise payout transfer on an APPROVED run (FINANCE_CHECKER)
curl -X POST https://<SERVICE_URL>/v1/settlements/<snapshotId>/lines/<payoutLineId>/transfer \
  -H "Authorization: Bearer <CHECKER_JWT>"

# 6. Export PND.54 CSV for NON_RESIDENT (15% WHT) lines on an APPROVED run (ADMIN only)
curl -X GET https://<SERVICE_URL>/v1/settlements/<snapshotId>/pnd54 \
  -H "Authorization: Bearer <ADMIN_JWT>" -o pnd54.csv
```

---

## Safe Recalculation & Rollback Procedure

### Preferred path (always use this for non-APPROVED runs)
Do **not** delete rows from `finance_mlm.settlement_runs` with raw SQL when recalculating a run: `finance_mlm.adjustments` references `settlement_run_id` by foreign key (and `payout_documents` references `payout_lines`), so deleting the run breaks or fails on linked adjustments.

Instead, recalculate safely in place via the API:
1. If the run is `SUBMITTED` and not stale, have `FINANCE_CHECKER` reject it (`POST /v1/settlements/:snapshotId/reject`).
2. Fix any underlying adjustments or tutor eligibility/KYC/recipient data.
3. Call `POST /v1/settlements/:snapshotId/refresh` (as `ADMIN`) — this atomically claims the run, replaces its `payout_lines` in a transaction, preserves all linked `adjustments`, and returns the run to `DRAFT` ready for re-submission.

### Emergency SQL cleanup (unapproved, orphan-only runs)
> ⚠️ **NEVER delete an `APPROVED` run.** Once `status = 'APPROVED'`, `payout_documents`, stamped `payment_intents.commission_settlement_run_id`, carry-forward adjustments, and Omise transfers exist — follow `payout-incident-response.md` and escalate to Finance Lead + CTO.

Only if a `DRAFT` or `REJECTED` run has **zero** linked `adjustments` and **zero** `payout_documents` (verify first!):

```sql
-- 0. Pre-check: ALL counts must be 0 and status must be DRAFT or REJECTED
SELECT status FROM finance_mlm.settlement_runs WHERE settlement_run_id = '<snapshotId>';
SELECT count(*) AS linked_adjustments FROM finance_mlm.adjustments WHERE settlement_run_id = '<snapshotId>';
SELECT count(*) AS linked_docs
FROM finance_mlm.payout_documents pd
JOIN finance_mlm.payout_lines pl USING (payout_line_id)
WHERE pl.settlement_run_id = '<snapshotId>';

-- Only if status IN ('DRAFT','REJECTED') and both counts = 0:
BEGIN;
DELETE FROM finance_mlm.payout_lines WHERE settlement_run_id = '<snapshotId>';
DELETE FROM finance_mlm.settlement_runs WHERE settlement_run_id = '<snapshotId>' AND status IN ('DRAFT', 'REJECTED');
COMMIT;
```

Then re-trigger from Step 4.

---

## Escalation

1. **On-call engineer** → verify scheduler + service health (Steps 1–3)
2. **Finance Admin (`ADMIN`)** → review, refresh, and submit draft (Step 5)
3. **Finance Checker (`FINANCE_CHECKER`)** → review and approve/reject submitted run (Step 5)
4. **Finance Lead** → approve remediation for any `APPROVED` run incident (`payout-incident-response.md`)
5. **CTO** → if ledger/data integrity or duplicate approval is in question

---

## Related

- [Payout Incident Response](./payout-incident-response.md)
- [Monitoring Alerts → Discord](./monitoring-alerts.md)
- [Backup and Disaster Recovery](./backup-and-recovery.md)
- `infra/cloud-scheduler/apply-scheduler.sh`
- `infra/cloud-scheduler/settlement-cron.yaml`
- `services/finance-mlm-service/src/controllers/settlementController.ts`
- `services/finance-mlm-service/src/services/settlementService.ts`
- `services/finance-mlm-service/src/services/payoutPolicy.ts`
