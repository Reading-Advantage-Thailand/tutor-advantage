#!/usr/bin/env bash
# Tutor Advantage — Cloud Scheduler setup for the live ta-* jobs.
# Safe to re-run: looks up each job by resource name and creates or patches it
# in place. Keeps secrets out of command lines by writing JSON bodies to a
# 0600 temp directory and reading X-Internal-Key from Secret Manager at run time.
#
# Note: ta-monthly-settlement-draft (settlement-cron.yaml) is OPT-IN via
# INCLUDE_SETTLEMENT_CRON=1 so normal runs never turn on automated settlement
# before Finance/Owner sign-off. When enabled, it creates DRAFT runs only
# (SYSTEM_SCHEDULER — never submits or approves; human Makers-Checkers stays
# enforced) and is covered automatically by the TA: Cloud Scheduler job failed
# monitoring policy (^ta-) and DR pause filter (see docs/runbooks/settlement-runbook.md
# and docs/runbooks/backup-and-recovery.md).
#
# Usage:
#   infra/cloud-scheduler/apply-scheduler.sh                                   # apply the 4 always-on jobs
#   DRY_RUN=1 infra/cloud-scheduler/apply-scheduler.sh                         # print JSON bodies only
#   DRY_RUN=1 INCLUDE_SETTLEMENT_CRON=1 infra/cloud-scheduler/apply-scheduler.sh  # preview with monthly settlement draft job
#   INCLUDE_SETTLEMENT_CRON=1 infra/cloud-scheduler/apply-scheduler.sh         # apply all 5 jobs (opt-in settlement draft)
#
# Env overrides:
#   PROJECT (reading-advantage), REGION (asia-southeast1)
#   LEARNING_SERVICE_URL, FINANCE_MLM_SERVICE_URL
#     Base URL of each Cloud Run service. Default: gcloud run services describe.
#     In DRY_RUN a missing one becomes https://<service>.example.invalid.
#   INTERNAL_KEY_SECRET (ta-internal_api_key)
#     Secret Manager secret holding X-Internal-Key.
#   INCLUDE_SETTLEMENT_CRON (0)
#     Set to 1 or true to also create/patch ta-monthly-settlement-draft (DRAFT-only).
#   DRY_RUN_OUT
#     With DRY_RUN=1, also save each generated JSON payload as <DRY_RUN_OUT>/<job_id>.json.

set -euo pipefail

PROJECT="${PROJECT:-reading-advantage}"
REGION="${REGION:-asia-southeast1}"
DRY_RUN="${DRY_RUN:-0}"
DRY_RUN_OUT="${DRY_RUN_OUT:-}"
INCLUDE_SETTLEMENT_CRON="${INCLUDE_SETTLEMENT_CRON:-0}"
INTERNAL_KEY_SECRET="${INTERNAL_KEY_SECRET:-ta-internal_api_key}"
API="https://cloudscheduler.googleapis.com/v1/projects/${PROJECT}/locations/${REGION}"

is_dry_run() { [[ "$DRY_RUN" == "1" || "$DRY_RUN" == "true" ]]; }
include_settlement_cron() { [[ "$INCLUDE_SETTLEMENT_CRON" == "1" || "$INCLUDE_SETTLEMENT_CRON" == "true" ]]; }

JOBS=(
  ta-class-session-reminders
  ta-book-payment-reminders
  ta-daily-dispute-sync
  ta-ticket-overdue-digest
)
if include_settlement_cron; then
  JOBS+=(ta-monthly-settlement-draft)
fi

PY=""
for candidate in python3 python; do
  if command -v "$candidate" >/dev/null 2>&1 && "$candidate" -c 'import sys; sys.exit(0 if sys.version_info >= (3, 8) else 1)' >/dev/null 2>&1; then
    PY="$candidate"
    break
  fi
done
[[ -n "$PY" ]] || { echo "python3 (>= 3.8) is required" >&2; exit 1; }
command -v curl >/dev/null 2>&1 || { echo "curl is required" >&2; exit 1; }

umask 077
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

: >"$WORK/summary"
note() { echo "$1" >>"$WORK/summary"; }

cat >"$WORK/gen.py" <<'PY'
import base64, json, os, sys

PROJECT = os.environ["PROJECT"]
REGION = os.environ["REGION"]
PARENT = f"projects/{PROJECT}/locations/{REGION}"

JOB_SPECS = {
    "ta-class-session-reminders": {
        "service": "learning-service",
        "path": "/v1/internal/reminders/class-sessions",
        "description": "LINE reminder to students 15 minutes before each class session",
        "schedule": "*/5 * * * *",
        "body": '{"leadMinutes":15}',
        "attemptDeadline": "180s",
        "retryConfig": {
            "retryCount": 1,
            "minBackoffDuration": "30s",
            "maxBackoffDuration": "60s",
            "maxDoublings": 1,
        },
    },
    "ta-book-payment-reminders": {
        "service": "learning-service",
        "path": "/v1/internal/reminders/book-payments",
        "description": "Daily LINE follow-up for opened books that are still unpaid",
        "schedule": "0 10 * * *",
        "body": "{}",
        "attemptDeadline": "300s",
        "retryConfig": {
            "retryCount": 5,
            "minBackoffDuration": "60s",
            "maxBackoffDuration": "3600s",
            "maxDoublings": 5,
        },
    },
    "ta-daily-dispute-sync": {
        "service": "finance-mlm-service",
        "path": "/v1/internal/payments/sync-disputes",
        "description": "Pulls Omise disputes and refunds daily (chargeback protection)",
        "schedule": "15 6 * * *",
        "body": '{"sinceDays":45}',
        "attemptDeadline": "180s",
        "retryConfig": {
            "retryCount": 3,
            "minBackoffDuration": "30s",
            "maxBackoffDuration": "3600s",
            "maxDoublings": 5,
        },
    },
    "ta-ticket-overdue-digest": {
        "service": "learning-service",
        "path": "/v1/internal/tickets/overdue-digest",
        "description": "Daily Discord digest of support tickets past their first-response deadline",
        "schedule": "0 9 * * *",
        "body": "{}",
        "attemptDeadline": "60s",
        "retryConfig": {
            "retryCount": 2,
            "minBackoffDuration": "60s",
            "maxBackoffDuration": "300s",
            "maxDoublings": 2,
        },
    },
    "ta-monthly-settlement-draft": {
        "service": "finance-mlm-service",
        "path": "/v1/internal/settlement/auto-run",
        "description": "Creates DRAFT monthly settlement preview on the 1st of each month (00:05 ICT) — never submits or approves",
        "schedule": "5 0 1 * *",
        "body": "{}",
        "attemptDeadline": "300s",
        "retryConfig": {
            "retryCount": 3,
            "minBackoffDuration": "60s",
            "maxBackoffDuration": "3600s",
            "maxDoublings": 5,
        },
    },
}


def cmd_job(out, job_id, base_url, key_file):
    spec = JOB_SPECS[job_id]
    if key_file:
        with open(key_file, encoding="utf-8") as f:
            internal_key = f.read().strip()
    else:
        internal_key = "<read from Secret Manager at run time>"

    payload = {
        "name": f"{PARENT}/jobs/{job_id}",
        "description": spec["description"],
        "schedule": spec["schedule"],
        "timeZone": "Asia/Bangkok",
        "attemptDeadline": spec["attemptDeadline"],
        "retryConfig": spec["retryConfig"],
        "httpTarget": {
            "uri": f"{base_url.rstrip('/')}{spec['path']}",
            "httpMethod": "POST",
            "headers": {
                "Content-Type": "application/json",
                "X-Internal-Key": internal_key,
            },
            "body": base64.b64encode(spec["body"].encode("utf-8")).decode("ascii"),
        },
    }
    with open(out, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)
        f.write("\n")


def cmd_service_for(job_id):
    print(JOB_SPECS[job_id]["service"])


def cmd_exists(list_file, job_id):
    with open(list_file, encoding="utf-8") as f:
        data = json.load(f)
    target = f"{PARENT}/jobs/{job_id}"
    for item in data.get("jobs", []):
        if item.get("name") == target:
            print(target)
            return


COMMANDS = {
    "job": cmd_job,
    "service-for": cmd_service_for,
    "exists": cmd_exists,
}

if __name__ == "__main__":
    COMMANDS[sys.argv[1]](*sys.argv[2:])
PY

gen() {
  PROJECT="$PROJECT" REGION="$REGION" "$PY" "$WORK/gen.py" "$@"
}

if ! is_dry_run; then
  command -v gcloud >/dev/null 2>&1 || { echo "gcloud is required" >&2; exit 1; }
  printf 'Authorization: Bearer %s\n' "$(gcloud auth print-access-token)" >"$WORK/auth_header"
fi

api() {
  local method="$1" url="$2" body="${3:-}" code
  local args=(-sS -o "$WORK/resp.json" -w '%{http_code}' -X "$method"
    -H @"$WORK/auth_header" -H 'Content-Type: application/json; charset=utf-8')
  [[ -n "$body" ]] && args+=(--data-binary @"$body")
  code="$(curl "${args[@]}" "$url")"
  if [[ "$code" -ge 300 ]]; then
    echo "ERROR: $method ${url%%\?*} → HTTP $code" >&2
    cat "$WORK/resp.json" >&2
    exit 1
  fi
}

service_url() {
  local service="$1" var url
  var="$(echo "$service" | tr '[:lower:]-' '[:upper:]_')_URL"
  url="${!var:-}"
  if [[ -z "$url" ]]; then
    if is_dry_run; then
      url="https://${service}.example.invalid"
    else
      url="$(gcloud run services describe "$service" --project="$PROJECT" --region="$REGION" --format='value(status.url)')"
    fi
  fi
  [[ -n "$url" ]] || { echo "Could not resolve URL of $service (set $var)" >&2; exit 1; }
  echo "${url%/}"
}

LEARNING_URL="$(service_url learning-service)"
FINANCE_URL="$(service_url finance-mlm-service)"

KEY_FILE=""
if ! is_dry_run; then
  api GET "$API/jobs?pageSize=200"
  cp "$WORK/resp.json" "$WORK/jobs-list.json"
  gcloud secrets versions access latest --secret="$INTERNAL_KEY_SECRET" --project="$PROJECT" >"$WORK/internal_key"
  KEY_FILE="$WORK/internal_key"
fi

UPDATE_MASK="description,schedule,timeZone,attemptDeadline,retryConfig,httpTarget"

for job_id in "${JOBS[@]}"; do
  svc="$(gen service-for "$job_id")"
  if [[ "$svc" == "finance-mlm-service" ]]; then
    base="$FINANCE_URL"
  else
    base="$LEARNING_URL"
  fi
  gen job "$WORK/$job_id.json" "$job_id" "$base" "$KEY_FILE"

  if is_dry_run; then
    echo "----- jobs: $job_id (create or update) -----" >&2
    cat "$WORK/$job_id.json" >&2
    if [[ -n "$DRY_RUN_OUT" ]]; then
      mkdir -p "$DRY_RUN_OUT"
      cp "$WORK/$job_id.json" "$DRY_RUN_OUT/$job_id.json"
    fi
    note "[dry-run] job: $job_id → $base"
  else
    existing="$(gen exists "$WORK/jobs-list.json" "$job_id")"
    if [[ -n "$existing" ]]; then
      api PATCH "https://cloudscheduler.googleapis.com/v1/$existing?updateMask=$UPDATE_MASK" "$WORK/$job_id.json"
      note "updated  job: $job_id"
    else
      api POST "$API/jobs" "$WORK/$job_id.json"
      note "created  job: $job_id"
    fi
    rm -f "$WORK/$job_id.json"
  fi
done

echo
echo "Cloud Scheduler setup for project $PROJECT ($REGION)$(is_dry_run && echo ' (DRY RUN — nothing changed)'):"
sed 's/^/  /' "$WORK/summary"
if include_settlement_cron; then
  echo "  note: ta-monthly-settlement-draft enabled (DRAFT-only — never submits or approves)"
else
  echo "  note: ta-monthly-settlement-draft skipped (set INCLUDE_SETTLEMENT_CRON=1 to manage DRAFT-only monthly settlement job)"
fi
