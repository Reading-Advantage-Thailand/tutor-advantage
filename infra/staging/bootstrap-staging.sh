#!/usr/bin/env bash
# Tutor Advantage — One-time Staging Environment bootstrap on GCP.
# Provisions an isolated staging database (tutor_advantage_staging) on cloud-sql
# and creates staging Secret Manager secrets + IAM bindings without touching
# any production database or secret.
#
# Safe to re-run (idempotent).
#
# Usage:
#   infra/staging/bootstrap-staging.sh
#   DRY_RUN=1 infra/staging/bootstrap-staging.sh

set -euo pipefail

PROJECT="${PROJECT:-reading-advantage}"
REGION="${REGION:-asia-southeast1}"
INSTANCE="${INSTANCE:-cloud-sql}"
STAGING_DB="${STAGING_DB:-tutor_advantage_staging}"
DRY_RUN="${DRY_RUN:-0}"

STAGING_SECRETS=(
  ta-staging-database_url
  ta-staging-jwt_secret
  ta-staging-internal_api_key
  ta-staging-pii_encryption_key
  ta-staging-omise_private_key
  ta-staging-omise_public_key
  ta-staging-omise_webhook_secret
  ta-staging-storytime-service-secret
)

is_dry_run() { [[ "$DRY_RUN" == "1" || "$DRY_RUN" == "true" ]]; }

run_cmd() {
  if is_dry_run; then
    echo "[dry-run] $*"
  else
    "$@"
  fi
}

if [[ "$STAGING_DB" == "tutor_advantage" ]]; then
  echo "ERROR: STAGING_DB must never be the production database (tutor_advantage)" >&2
  exit 1
fi

if ! is_dry_run; then
  command -v gcloud >/dev/null 2>&1 || { echo "gcloud is required" >&2; exit 1; }
  command -v openssl >/dev/null 2>&1 || { echo "openssl is required" >&2; exit 1; }
fi

echo "=== 1. Staging Cloud SQL database ($STAGING_DB on $INSTANCE) ==="
if is_dry_run; then
  echo "[dry-run] Check if database $STAGING_DB exists on $INSTANCE; create if missing"
  echo "[dry-run] gcloud sql databases create $STAGING_DB --instance=$INSTANCE --project=$PROJECT"
else
  if gcloud sql databases describe "$STAGING_DB" --instance="$INSTANCE" --project="$PROJECT" >/dev/null 2>&1; then
    echo "Database $STAGING_DB already exists."
  else
    gcloud sql databases create "$STAGING_DB" --instance="$INSTANCE" --project="$PROJECT"
    echo "Created database $STAGING_DB."
  fi
fi

echo ""
echo "=== 2. Staging Secret Manager secrets ==="
for secret in "${STAGING_SECRETS[@]}"; do
  if [[ "$secret" != ta-staging-* ]]; then
    echo "ERROR: Refusing to manage non-staging secret: $secret" >&2
    exit 1
  fi
  if is_dry_run; then
    echo "[dry-run] Ensure secret $secret exists (create placeholder if missing)"
  else
    if gcloud secrets describe "$secret" --project="$PROJECT" >/dev/null 2>&1; then
      echo "Secret $secret already exists."
    else
      gcloud secrets create "$secret" --project="$PROJECT" --replication-policy=automatic
      case "$secret" in
        ta-staging-jwt_secret|ta-staging-internal_api_key|ta-staging-storytime-service-secret)
          openssl rand -hex 32 | tr -d '\n' | gcloud secrets versions add "$secret" --project="$PROJECT" --data-file=-
          echo "Created $secret with generated random value."
          ;;
        ta-staging-pii_encryption_key)
          openssl rand -base64 32 | tr -d '\n' | gcloud secrets versions add "$secret" --project="$PROJECT" --data-file=-
          echo "Created $secret with generated AES key."
          ;;
        *)
          printf 'REPLACE_WITH_STAGING_VALUE' | gcloud secrets versions add "$secret" --project="$PROJECT" --data-file=-
          echo "Created $secret with placeholder (MUST replace before deploying!)."
          ;;
      esac
    fi
  fi
done

echo ""
echo "=== 3. Grant secretAccessor to runtime service accounts ==="
grant_secret() {
  local secret="$1" sa="$2"
  run_cmd gcloud secrets add-iam-policy-binding "$secret" \
    --project="$PROJECT" \
    --member="serviceAccount:${sa}@${PROJECT}.iam.gserviceaccount.com" \
    --role="roles/secretmanager.secretAccessor" \
    --quiet
}

grant_secret ta-staging-database_url ta-staging-db-migrate
grant_secret ta-staging-database_url ta-staging-admin-console-run
for sa in ta-staging-identity-run ta-staging-learning-run ta-staging-finance-run; do
  grant_secret ta-staging-database_url "$sa"
  grant_secret ta-staging-jwt_secret "$sa"
  grant_secret ta-staging-internal_api_key "$sa"
done
for sa in ta-staging-admin-console-run ta-staging-student-liff-run ta-staging-tutor-pwa-run; do
  grant_secret ta-staging-jwt_secret "$sa"
done

grant_secret ta-staging-pii_encryption_key ta-staging-identity-run
grant_secret ta-staging-pii_encryption_key ta-staging-finance-run
grant_secret ta-staging-omise_private_key ta-staging-finance-run
grant_secret ta-staging-omise_public_key ta-staging-finance-run
grant_secret ta-staging-omise_webhook_secret ta-staging-finance-run
grant_secret ta-staging-storytime-service-secret ta-staging-learning-run
grant_secret ta-staging-storytime-service-secret ta-staging-storytime-run

echo ""
echo "=== 4. Manual follow-up checklist before running Deploy to Staging ==="
cat <<'EOF'
1. Populate placeholder secrets in Secret Manager:
   - ta-staging-database_url: same postgres host/creds as ta-database_url,
     with database name set to /tutor_advantage_staging
   - ta-staging-omise_private_key / public_key / webhook_secret:
     use Omise TEST mode keys (skey_test_... / pkey_test_...)
2. GitHub Repository -> Settings -> Environments -> create "staging" environment:
   - Optional variables: STAGING_ALLOWED_ORIGINS, STAGING_STORYTIME_APP_ORIGIN,
     STAGING_STUDENT_ORIGIN, STAGING_TEACHER_ORIGIN, STAGING_LEARNING_ORIGIN
   - Optional secrets: STAGING_NEXT_PUBLIC_LIFF_ID (staging LINE LIFF app)
3. Workload Identity Federation (WIF):
   - Verify the WIF provider condition allows the "staging" branch / environment
     (currently restricted to main in production deploy.yml).
4. OAuth & Webhooks:
   - Add staging URLs to Google OAuth redirect URIs, LINE Login / LIFF,
     and Omise Test Mode webhook endpoint.
5. First deploy:
   - Trigger GitHub Actions -> "Deploy to Staging" (workflow_dispatch) or push
     to the "staging" branch, then grant allUsers run.invoker if public
     access is needed for staging web/webhook endpoints.
EOF
