# Staging Environment Runbook

Tutor Advantage provides an isolated Cloud Run staging environment alongside
production in GCP project `reading-advantage` (`asia-southeast1`), defined in
[`.github/workflows/deploy-staging.yml`](../../.github/workflows/deploy-staging.yml)
and bootstrapped with [`infra/staging/bootstrap-staging.sh`](../../infra/staging/bootstrap-staging.sh).

## Isolation Boundaries

| Resource | Production | Staging |
|---|---|---|
| Cloud Run services | `identity-service`, `learning-service`, `finance-mlm-service`, `student-liff`, `tutor-pwa`, `admin-console`, `storytime` | Same names with `-staging` suffix |
| Cloud Run migration job | `tutor-advantage-db-migrate` | `tutor-advantage-db-migrate-staging` |
| Cloud SQL database | `tutor_advantage` | `tutor_advantage_staging` (on `cloud-sql`) |
| Secret Manager prefix | `ta-*` | `ta-staging-*` |
| Docker image tags | `<sha>`, `latest` | `staging-<sha>`, `staging-latest` |
| Omise keys | Live keys | **Test mode keys only** (`skey_test_...`, `pkey_test_...`) |

`deploy-staging.yml` enforces two fail-fast guardrails before any build or deploy:
1. `STAGING_DATABASE_SECRET` must not equal `ta-database_url`.
2. Every target Cloud Run service name must end with `-staging`.

## One-Time Setup

1. Preview what the bootstrap script creates:
   ```bash
   DRY_RUN=1 infra/staging/bootstrap-staging.sh
   ```
2. Run the bootstrap script:
   ```bash
   infra/staging/bootstrap-staging.sh
   ```
3. Replace placeholder secrets created by the script:
   - `ta-staging-database_url` → PostgreSQL connection string pointing to `/tutor_advantage_staging` (never `/tutor_advantage`)
   - `ta-staging-omise_private_key`, `ta-staging-omise_public_key`, `ta-staging-omise_webhook_secret` → Omise **Test Mode** credentials
4. In GitHub → **Settings → Environments**, create an environment named `staging`:
   - Add `STAGING_NEXT_PUBLIC_LIFF_ID` if testing LINE LIFF against a separate staging LIFF app.
   - Override `STAGING_ALLOWED_ORIGINS`, `STAGING_STORYTIME_APP_ORIGIN`, `STAGING_STUDENT_ORIGIN`, `STAGING_TEACHER_ORIGIN`, or `STAGING_LEARNING_ORIGIN` if staging uses custom domains or different Cloud Run URLs.
5. Ensure the Workload Identity Federation (WIF) provider attribute condition permits deployments from the `staging` branch / `staging` GitHub environment (or configure `STAGING_WIF_PROVIDER` and `STAGING_DEPLOYER_SA`).
6. Register staging callback/webhook URLs in:
   - Omise **Test Mode** Dashboard → Webhooks (`https://finance-mlm-service-staging-.../v1/payments/webhook`)
   - LINE Developers Console (staging LIFF endpoint + Login callback)
   - Google Cloud OAuth Client (authorized redirect URIs)

## Deploying to Staging

- **Automatic:** Push or merge to the `staging` branch (`deploy-staging.yml` runs `tutor-advantage-db-migrate-staging` and deploys all 7 `-staging` services).
- **Manual (any branch):** GitHub → **Actions → Deploy to Staging → Run workflow**
  - `services`: `all` or a comma-separated list (e.g. `learning-service,storytime`)
  - `run_migrations`: `true` (default) or `false`

## Staging QA Checklist

Before promoting risky changes (Prisma migrations, payment webhooks, auth/approval gates, Storytime launches) to `main`:
1. Verify `tutor-advantage-db-migrate-staging` succeeded without schema errors.
2. Check `/health` on backend `-staging` services and `/api/health` on `storytime-staging`.
3. Exercise a test-mode PromptPay/card checkout in `student-liff-staging` and verify Omise webhook activation.
4. Exercise tutor approval gate in `admin-console-staging` and `tutor-pwa-staging`.
5. Exercise Storytime launch + media signing from `student-liff-staging` / `tutor-pwa-staging` into `storytime-staging`.

## Resetting Staging Data

To reset `tutor_advantage_staging` cleanly without affecting production:
1. Drop and recreate only `tutor_advantage_staging`:
   ```bash
   gcloud sql databases delete tutor_advantage_staging --instance=cloud-sql --project=reading-advantage
   gcloud sql databases create tutor_advantage_staging --instance=cloud-sql --project=reading-advantage
   ```
2. Re-run the staging migration job:
   ```bash
   gcloud run jobs execute tutor-advantage-db-migrate-staging --region=asia-southeast1 --project=reading-advantage --wait
   ```
