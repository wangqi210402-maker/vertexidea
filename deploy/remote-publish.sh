#!/usr/bin/env bash
# Live publish on the mainland host (/opt/vertexidea, ddideo.com).
# Always stamps release.json and VITE_APP_RELEASE with the SAME value, then verifies.
#
#   bash deploy/remote-publish.sh [migration.sql ...]
#
# FAIL if vite build runs without VITE_APP_RELEASE, or if API release ≠ stamp.
set -euo pipefail

ROOT="${VERTEXIDEA_ROOT:-/opt/vertexidea}"
API_UNIT="${VERTEXIDEA_API_UNIT:-vertexidea-api}"
WORKER_UNIT="${VERTEXIDEA_WORKER_UNIT:-vertexidea-worker}"
HEALTH_URL="${VERTEXIDEA_HEALTH_URL:-http://127.0.0.1:3001/health}"
RELEASE_URL="${VERTEXIDEA_RELEASE_URL:-http://127.0.0.1:3001/api/v0/system/release}"

cd "$ROOT"

stamp="$(date -u +%Y%m%dT%H%M%SZ)"
release="0.1.0+${stamp}"
echo "PUBLISH ${release}"

printf '{"version":"0.1.0","release":"%s"}\n' "$release" > "$ROOT/release.json"
if [ -d "$ROOT/current" ]; then
  cp -a "$ROOT/release.json" "$ROOT/current/release.json"
fi

CI=1 pnpm install --frozen-lockfile=false --filter @vertexidea/api...
CI=1 pnpm install --frozen-lockfile=false --filter @vertexidea/web...

# REQUIRED: same stamp as release.json — never build without this.
VITE_APP_RELEASE="$release" \
  VITE_REPLICA_APP_URL="${VITE_REPLICA_APP_URL:-https://replica.ddideo.com}" \
  pnpm --filter @vertexidea/web exec vite build

if [ "$#" -gt 0 ]; then
  user="$(grep -E '^POSTGRES_USER=' deploy/.env | head -1 | cut -d= -f2- | tr -d '\r"')"
  db="$(grep -E '^POSTGRES_DB=' deploy/.env | head -1 | cut -d= -f2- | tr -d '\r"')"
  for f in "$@"; do
    if [ ! -f "$f" ]; then
      echo "missing migration $f" >&2
      exit 1
    fi
    echo "MIGRATE $f"
    docker exec -i deploy-postgres-1 psql -U "$user" -d "$db" -v ON_ERROR_STOP=1 < "$f"
  done
fi

systemctl stop "$WORKER_UNIT" || true
systemctl start "$WORKER_UNIT"
sed -i 's/\r$//' deploy/restart-api.sh
bash deploy/restart-api.sh "$ROOT"

ok=0
for _ in $(seq 1 12); do
  if curl -fsS --max-time 5 "$HEALTH_URL" >/dev/null; then
    ok=1
    echo HEALTH_OK
    break
  fi
  sleep 5
done
if [ "$ok" != 1 ]; then
  echo HEALTH_FAIL >&2
  journalctl -u "$API_UNIT" -n 40 --no-pager || true
  exit 1
fi

remote="$(curl -fsS --max-time 5 "$RELEASE_URL" | sed -n 's/.*"release":"\([^"]*\)".*/\1/p' | head -1)"
if [ "$remote" != "$release" ]; then
  echo "RELEASE_MISMATCH api=$remote expected=$release" >&2
  echo "Check RELEASE_FILE points at $ROOT/release.json (or current/copy)." >&2
  exit 1
fi

if ! grep -RhoF -- "$release" apps/web/dist >/dev/null 2>&1; then
  echo "DIST_MISSING_STAMP $release" >&2
  exit 1
fi

echo "RELEASE_OK $release"
systemctl is-active "$API_UNIT" "$WORKER_UNIT"
test -f apps/web/dist/index.html && echo DIST_OK
