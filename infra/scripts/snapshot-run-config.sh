#!/usr/bin/env bash
# Tutor Advantage — Capture a sanitized snapshot of live Cloud Run & Cloud
# Scheduler runtime configuration (plain env vars, secret names/refs, service
# accounts, annotations, and scheduler definitions with keys redacted).
# Never prints or stores secret values. Store output privately outside git.
#
# Usage:
#   infra/scripts/snapshot-run-config.sh
#   infra/scripts/snapshot-run-config.sh -o ta-run-config.yaml
#   infra/scripts/snapshot-run-config.sh --diff previous-snapshot.yaml
#   DRY_RUN=1 infra/scripts/snapshot-run-config.sh

set -euo pipefail

PROJECT="${PROJECT:-reading-advantage}"
REGION="${REGION:-asia-southeast1}"
DRY_RUN="${DRY_RUN:-0}"
OUT_FILE=""
DIFF_TARGET=""

SERVICES=(
  identity-service
  learning-service
  finance-mlm-service
  admin-console
  student-liff
  tutor-pwa
  storytime
)
MIGRATE_JOB="tutor-advantage-db-migrate"

usage() {
  cat <<'EOF'
Usage: snapshot-run-config.sh [-o FILE | --out FILE] [--diff PREVIOUS_FILE]

Options:
  -o, --out FILE     Output path (default: ta-run-config-YYYYMMDD.yaml)
  --diff FILE        Compare live config against a previous snapshot using diff -u
  -h, --help         Show this help message

Env:
  PROJECT (reading-advantage), REGION (asia-southeast1), DRY_RUN (0|1)
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    -o|--out)
      [[ $# -ge 2 ]] || { echo "Missing argument for $1" >&2; exit 1; }
      OUT_FILE="$2"
      shift 2
      ;;
    --diff)
      [[ $# -ge 2 ]] || { echo "Missing argument for $1" >&2; exit 1; }
      DIFF_TARGET="$2"
      shift 2
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      usage >&2
      exit 1
      ;;
  esac
done

is_dry_run() { [[ "$DRY_RUN" == "1" || "$DRY_RUN" == "true" ]]; }

PY=""
for candidate in python3 python; do
  if command -v "$candidate" >/dev/null 2>&1 && "$candidate" -c 'import sys; sys.exit(0 if sys.version_info >= (3, 8) else 1)' >/dev/null 2>&1; then
    PY="$candidate"
    break
  fi
done
[[ -n "$PY" ]] || { echo "python3 (>= 3.8) is required" >&2; exit 1; }

if [[ -z "$OUT_FILE" ]]; then
  OUT_FILE="ta-run-config-$(date -u +%Y%m%d).yaml"
fi

if [[ -n "$DIFF_TARGET" && ! -f "$DIFF_TARGET" ]] && ! is_dry_run; then
  echo "Diff target not found: $DIFF_TARGET" >&2
  exit 1
fi

if is_dry_run; then
  echo "[dry-run] Would capture sanitized runtime config for project=$PROJECT region=$REGION → $OUT_FILE"
  for s in "${SERVICES[@]}"; do
    echo "  gcloud run services describe $s --region=$REGION --project=$PROJECT --format='yaml(metadata.name,status.url,spec.template.spec.serviceAccountName,spec.template.metadata.annotations,spec.template.spec.containers[0].env)'"
  done
  echo "  gcloud run jobs describe $MIGRATE_JOB --region=$REGION --project=$PROJECT --format='yaml(metadata.name,spec.template.spec.template.spec.serviceAccountName,spec.template.spec.template.metadata.annotations,spec.template.spec.template.spec.containers[0].env)'"
  echo "  gcloud scheduler jobs list --location=$REGION --project=$PROJECT --filter='name~/jobs/ta-' --format=json (sanitizing X-Internal-Key)"
  if [[ -n "$DIFF_TARGET" ]]; then
    echo "[dry-run] Would run: diff -u $DIFF_TARGET $OUT_FILE"
  fi
  exit 0
fi

command -v gcloud >/dev/null 2>&1 || { echo "gcloud is required" >&2; exit 1; }

umask 077
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

SNAP="$WORK/snapshot.yaml"
{
  echo "# Tutor Advantage live runtime configuration snapshot (sanitized: no secret values)"
  echo "# Project: $PROJECT | Region: $REGION | Captured: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "# Store privately; do not commit to git."
  echo ""
  echo "services:"
  for s in "${SERVICES[@]}"; do
    echo "  - # $s"
    gcloud run services describe "$s" --region="$REGION" --project="$PROJECT" \
      --format='yaml(metadata.name,status.url,spec.template.spec.serviceAccountName,spec.template.metadata.annotations,spec.template.spec.containers[0].env)' \
      | sed 's/^/    /'
  done

  echo ""
  echo "jobs:"
  echo "  - # $MIGRATE_JOB"
  gcloud run jobs describe "$MIGRATE_JOB" --region="$REGION" --project="$PROJECT" \
    --format='yaml(metadata.name,spec.template.spec.template.spec.serviceAccountName,spec.template.spec.template.metadata.annotations,spec.template.spec.template.spec.containers[0].env)' \
    | sed 's/^/    /'

  echo ""
  echo "scheduler:"
} >"$SNAP"

gcloud scheduler jobs list --location="$REGION" --project="$PROJECT" \
  --filter='name~/jobs/ta-' --format=json >"$WORK/scheduler.json"

"$PY" - "$WORK/scheduler.json" >>"$SNAP" <<'PY'
import json, sys

with open(sys.argv[1], encoding="utf-8") as f:
    jobs = json.load(f)

SENSITIVE = {"x-internal-key", "authorization", "cookie"}
for job in sorted(jobs, key=lambda j: j.get("name", "")):
    http = job.get("httpTarget", {})
    headers = dict(http.get("headers", {}))
    for k in list(headers):
        if k.lower() in SENSITIVE:
            headers[k] = "<REDACTED>"
    entry = {
        "name": job.get("name"),
        "state": job.get("state"),
        "schedule": job.get("schedule"),
        "timeZone": job.get("timeZone"),
        "attemptDeadline": job.get("attemptDeadline"),
        "retryConfig": job.get("retryConfig"),
        "httpTarget": {
            "uri": http.get("uri"),
            "httpMethod": http.get("httpMethod"),
            "headers": headers,
        },
    }
    print("  - " + json.dumps(entry, ensure_ascii=False))
PY

cp "$SNAP" "$OUT_FILE"
echo "Saved sanitized snapshot to: $OUT_FILE"
echo "Reminder: store this file privately and never commit it to git."

if [[ -n "$DIFF_TARGET" ]]; then
  echo
  echo "Comparing against $DIFF_TARGET:"
  if diff -u "$DIFF_TARGET" "$OUT_FILE"; then
    echo "No drift detected."
  else
    echo "Drift detected between $DIFF_TARGET and $OUT_FILE (review diff above)."
  fi
fi
