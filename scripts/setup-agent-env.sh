#!/usr/bin/env bash
set -euo pipefail

NODE_VERSION="22.24.0"

# Ensure ~/.bashrc executes in non-interactive shells (e.g. via BASH_ENV)
if [ -f "$HOME/.bashrc" ]; then
  sed -i '/case \$- in/,/esac/d' "$HOME/.bashrc" 2>/dev/null || true
fi

# Switch to Node.js 22.24.0 when nvm is installed so npm matches package.json engines and CI
if [ -z "${NVM_DIR:-}" ]; then
  if [ -s "/opt/nvm/nvm.sh" ]; then
    NVM_DIR="/opt/nvm"
  elif [ -s "$HOME/.nvm/nvm.sh" ]; then
    NVM_DIR="$HOME/.nvm"
  fi
fi

if [ -n "${NVM_DIR:-}" ] && [ -s "$NVM_DIR/nvm.sh" ]; then
  set +u
  # shellcheck source=/dev/null
  . "$NVM_DIR/nvm.sh"
  if ! nvm ls "$NODE_VERSION" >/dev/null 2>&1; then
    nvm install "$NODE_VERSION"
  fi
  nvm use "$NODE_VERSION"
  nvm alias default "$NODE_VERSION" >/dev/null 2>&1 || true
  NODE_BIN_DIR="$(dirname "$(command -v node)")"
  if [ -w "$NVM_DIR" ] && [ -L "$NVM_DIR/current" ]; then
    ln -sfn "$(dirname "$NODE_BIN_DIR")" "$NVM_DIR/current"
  fi
  set -u
  if [ -f "$HOME/.bashrc" ]; then
    EXPORT_LINE="export PATH=\"$NODE_BIN_DIR:\$PATH\""
    grep -qxF "$EXPORT_LINE" "$HOME/.bashrc" || echo "$EXPORT_LINE" >> "$HOME/.bashrc"
  fi
fi

# Install workspace dependencies, generate Prisma client, and build shared packages
npm ci
npx prisma generate --schema=packages/database/prisma/schema.prisma
npm run build:packages

# Materialize root .env from the single multiline DOTENV_CONTENT variable when configured.
# This avoids entering dozens of individual variables in Remote Agents settings and keeps
# process.env.DATABASE_URL unset so integration tests continue using .env.integration.
if [ -n "${DOTENV_CONTENT:-}" ]; then
  printf '%s\n' "$DOTENV_CONTENT" | tr -d '\r' > .env
  chmod 600 .env
fi

# Materialize service-account.json from GCP_SA_JSON when configured (gitignored).
if [ -n "${GCP_SA_JSON:-}" ]; then
  printf '%s\n' "$GCP_SA_JSON" | tr -d '\r' > service-account.json
  chmod 600 service-account.json
fi

# Ensure Playwright Chromium matches the pinned @playwright/test version
npx playwright install chromium

# Provision a local PostgreSQL 16 test database for integration tests on Linux VMs
if [ "$(uname -s)" = "Linux" ] && [ "$(id -u)" -ne 0 ] && command -v apt-get >/dev/null 2>&1; then
  PG_BIN="/usr/lib/postgresql/16/bin"
  if [ ! -x "$PG_BIN/pg_ctl" ] || ! command -v psql >/dev/null 2>&1; then
    SUDO=""
    if command -v sudo >/dev/null 2>&1; then
      SUDO="sudo"
    fi
    $SUDO env DEBIAN_FRONTEND=noninteractive apt-get update
    $SUDO env DEBIAN_FRONTEND=noninteractive apt-get install -y postgresql-16 postgresql-client-16
  fi

  PGDATA="$HOME/.pgdata"
  PGRUN="$HOME/.pgrun"
  mkdir -p "$PGRUN"

  if [ ! -f "$PGDATA/PG_VERSION" ]; then
    "$PG_BIN/initdb" -D "$PGDATA" -U postgres --encoding=UTF8 --auth=trust
    {
      echo "listen_addresses = '127.0.0.1'"
      echo "port = 5432"
      echo "unix_socket_directories = '$PGRUN'"
    } >> "$PGDATA/postgresql.conf"
  fi

  if ! pg_isready -h 127.0.0.1 -p 5432 -q; then
    "$PG_BIN/pg_ctl" -D "$PGDATA" -l "$PGRUN/postgres.log" start
    for _ in $(seq 1 30); do
      if pg_isready -h 127.0.0.1 -p 5432 -q; then
        break
      fi
      sleep 0.5
    done
  fi

  if [ ! -f .env.integration ] && [ -f .env.integration.example ]; then
    cp .env.integration.example .env.integration
  fi

  if [ -f .env.integration ]; then
    TEST_DB_URL="$(grep -E '^DATABASE_URL=' .env.integration | head -n 1 | cut -d= -f2- | tr -d '\r')"
    if [ -n "$TEST_DB_URL" ]; then
      ADMIN_DB_URL="${TEST_DB_URL%/*}/postgres"
      TEST_DB_NAME="${TEST_DB_URL##*/}"
      TEST_DB_NAME="${TEST_DB_NAME%%\?*}"
      if [[ "$TEST_DB_NAME" =~ ^[A-Za-z0-9_]+$ ]]; then
        if ! psql "$ADMIN_DB_URL" -tAc "SELECT 1 FROM pg_database WHERE datname = '$TEST_DB_NAME'" | grep -q 1; then
          psql "$ADMIN_DB_URL" -c "CREATE DATABASE \"$TEST_DB_NAME\";"
        fi
        DATABASE_URL="$TEST_DB_URL" npx prisma migrate deploy --schema=packages/database/prisma/schema.prisma
      fi
    fi
  fi

  # If .env points DATABASE_URL at this sandbox's local Postgres 16, create & migrate it too
  if [ -f .env ]; then
    APP_DB_URL="$({ grep -E '^DATABASE_URL=' .env || true; } | head -n 1 | cut -d= -f2- | tr -d '\r' | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//")"
    if [[ "$APP_DB_URL" =~ ^postgres(ql)?://[^/]*@(127\.0\.0\.1|localhost):5432/ ]]; then
      APP_ADMIN_DB_URL="${APP_DB_URL%/*}/postgres"
      APP_DB_NAME="${APP_DB_URL##*/}"
      APP_DB_NAME="${APP_DB_NAME%%\?*}"
      if [[ "$APP_DB_NAME" =~ ^[A-Za-z0-9_]+$ ]]; then
        if ! psql "$APP_ADMIN_DB_URL" -tAc "SELECT 1 FROM pg_database WHERE datname = '$APP_DB_NAME'" | grep -q 1; then
          psql "$APP_ADMIN_DB_URL" -c "CREATE DATABASE \"$APP_DB_NAME\";"
        fi
        DATABASE_URL="$APP_DB_URL" npx prisma migrate deploy --schema=packages/database/prisma/schema.prisma
      fi
    fi
  fi
fi

# Download and start Cloud SQL Auth Proxy on 127.0.0.1:5434 when service-account.json is present.
# Port 5432 is reserved for the sandbox's local PostgreSQL 16.
if [ "$(uname -s)" = "Linux" ] && [ -f service-account.json ]; then
  CLOUD_SQL_INSTANCE="${CLOUD_SQL_INSTANCE:-reading-advantage:asia-southeast1:cloud-sql}"
  CLOUD_SQL_PROXY_PORT="${CLOUD_SQL_PROXY_PORT:-5434}"
  CLOUD_SQL_PROXY_VERSION="v2.28.4"
  PROXY_BIN="$HOME/.local/bin/cloud-sql-proxy"
  PROXY_LOG_DIR="$HOME/.pgrun"
  mkdir -p "$HOME/.local/bin" "$PROXY_LOG_DIR"

  case "$(uname -m)" in
    x86_64|amd64)
      PROXY_ARCH="amd64"
      PROXY_SHA256="9fe4c977265867453b033db36e2d59953ef1562951477163dd9bf4cced1b8025"
      ;;
    aarch64|arm64)
      PROXY_ARCH="arm64"
      PROXY_SHA256="c61d5e5ce5e14e5622d3fc291a2081e6fc9eca5b0239c5eeb4643171603e3196"
      ;;
    *)
      PROXY_ARCH=""
      PROXY_SHA256=""
      ;;
  esac

  if [ -n "$PROXY_ARCH" ] && [ ! -x "$PROXY_BIN" ] && command -v curl >/dev/null 2>&1; then
    PROXY_URL="https://storage.googleapis.com/cloud-sql-connectors/cloud-sql-proxy/${CLOUD_SQL_PROXY_VERSION}/cloud-sql-proxy.linux.${PROXY_ARCH}"
    if curl -fsSL "$PROXY_URL" -o "${PROXY_BIN}.tmp"; then
      if command -v sha256sum >/dev/null 2>&1; then
        if echo "${PROXY_SHA256}  ${PROXY_BIN}.tmp" | sha256sum -c - >/dev/null 2>&1; then
          chmod +x "${PROXY_BIN}.tmp"
          mv "${PROXY_BIN}.tmp" "$PROXY_BIN"
        else
          rm -f "${PROXY_BIN}.tmp"
          echo "Warning: cloud-sql-proxy checksum mismatch; skipping proxy setup." >&2
        fi
      else
        chmod +x "${PROXY_BIN}.tmp"
        mv "${PROXY_BIN}.tmp" "$PROXY_BIN"
      fi
    else
      rm -f "${PROXY_BIN}.tmp"
      echo "Warning: failed to download cloud-sql-proxy; skipping proxy setup." >&2
    fi
  fi

  if [ -x "$PROXY_BIN" ]; then
    ln -sfn "$PROXY_BIN" ./cloud-sql-proxy
    if [ -f "$HOME/.bashrc" ]; then
      LOCAL_BIN_EXPORT='export PATH="$HOME/.local/bin:$PATH"'
      grep -qxF "$LOCAL_BIN_EXPORT" "$HOME/.bashrc" || echo "$LOCAL_BIN_EXPORT" >> "$HOME/.bashrc"
    fi
    if ! (command -v pg_isready >/dev/null 2>&1 && pg_isready -h 127.0.0.1 -p "$CLOUD_SQL_PROXY_PORT" -q); then
      nohup "$PROXY_BIN" "$CLOUD_SQL_INSTANCE" \
        --credentials-file="$(pwd)/service-account.json" \
        --address=127.0.0.1 \
        --port="$CLOUD_SQL_PROXY_PORT" \
        </dev/null >"$PROXY_LOG_DIR/cloud-sql-proxy.log" 2>&1 &
      if command -v pg_isready >/dev/null 2>&1; then
        for _ in $(seq 1 20); do
          if pg_isready -h 127.0.0.1 -p "$CLOUD_SQL_PROXY_PORT" -q; then
            break
          fi
          sleep 0.5
        done
      fi
    fi
  fi
fi
