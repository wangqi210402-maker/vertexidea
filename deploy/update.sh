#!/usr/bin/env bash
# Publish or roll back a Vertexidea release without aborting active jobs.
# Keeps the newest 3 release directories (RELEASE_KEEP). The live directory is never deleted.
#
#   update.sh publish <source-dir>
#   update.sh rollback
set -euo pipefail

ROOT="${VERTEXIDEA_ROOT:-/opt/vertexidea}"
KEEP=3
API_UNIT=vertexidea-api
WORKER_UNIT=vertexidea-worker
ENV_FILE="${VERTEXIDEA_ENV:-$ROOT/deploy/.env}"

usage() {
  echo "usage: update.sh publish <source-dir>" >&2
  echo "       update.sh rollback" >&2
  exit 2
}

current_dir() {
  if [ -L "$ROOT/current" ] || [ -d "$ROOT/current" ]; then
    readlink -f "$ROOT/current"
  else
    echo ""
  fi
}

install_units() {
  local release="$1"
  sed "s/\r$//" "$release/deploy/vertexidea-api.service" > /etc/systemd/system/vertexidea-api.service
  sed "s/\r$//" "$release/deploy/vertexidea-worker.service" > /etc/systemd/system/vertexidea-worker.service
  if [ -f "$release/deploy/vertexidea-api.socket" ]; then
    sed "s/\r$//" "$release/deploy/vertexidea-api.socket" > /etc/systemd/system/vertexidea-api.socket
  fi
  systemctl daemon-reload
}

install_nginx() {
  local release="$1"
  local conf="$release/deploy/nginx-app.vertexidea.com.conf"
  if [ ! -f "$conf" ]; then
    return 0
  fi
  sed "s/\r$//" "$conf" > /etc/nginx/sites-available/app.vertexidea.com
  nginx -t
  systemctl reload nginx
}

backup_runtime() {
  mkdir -p /run/vertexidea-update
  cp -a /etc/systemd/system/vertexidea-api.service /run/vertexidea-update/api.service 2>/dev/null || true
  cp -a /etc/systemd/system/vertexidea-worker.service /run/vertexidea-update/worker.service 2>/dev/null || true
  rm -f /run/vertexidea-update/api.socket /run/vertexidea-update/api.socket.conf
  cp -a /etc/systemd/system/vertexidea-api.socket /run/vertexidea-update/api.socket 2>/dev/null || true
  cp -a /etc/systemd/system/vertexidea-api.service.d/socket.conf /run/vertexidea-update/api.socket.conf 2>/dev/null || true
  cp -a /etc/nginx/sites-available/app.vertexidea.com /run/vertexidea-update/nginx.conf 2>/dev/null || true
}

restore_runtime() {
  local previous="$1"
  if [ -n "$previous" ]; then
    ln -sfn "$previous" "$ROOT/current"
  elif [ -L "$ROOT/current" ]; then
    rm -f "$ROOT/current"
  fi
  if [ -f /run/vertexidea-update/api.service ]; then
    cp -a /run/vertexidea-update/api.service /etc/systemd/system/vertexidea-api.service
  fi
  if [ -f /run/vertexidea-update/worker.service ]; then
    cp -a /run/vertexidea-update/worker.service /etc/systemd/system/vertexidea-worker.service
  fi
  if [ -f /run/vertexidea-update/api.socket ]; then
    cp -a /run/vertexidea-update/api.socket /etc/systemd/system/vertexidea-api.socket
    if [ -f /run/vertexidea-update/api.socket.conf ]; then
      mkdir -p /etc/systemd/system/vertexidea-api.service.d
      cp -a /run/vertexidea-update/api.socket.conf /etc/systemd/system/vertexidea-api.service.d/socket.conf
    fi
  else
    systemctl stop vertexidea-api.socket || true
    systemctl disable vertexidea-api.socket || true
    rm -f /etc/systemd/system/vertexidea-api.service.d/socket.conf
  fi
  systemctl daemon-reload
  systemctl restart "$WORKER_UNIT" || true
  systemctl restart "$API_UNIT" || true
  if [ -f /run/vertexidea-update/nginx.conf ]; then
    cp -a /run/vertexidea-update/nginx.conf /etc/nginx/sites-available/app.vertexidea.com
    nginx -t && systemctl reload nginx || true
  fi
}

wait_healthy() {
  local attempt
  for attempt in 1 2 3 4 5 6 7 8 9 10 11 12; do
    if curl -fsS --max-time 5 http://127.0.0.1:3001/health >/dev/null; then
      return 0
    fi
    sleep 5
  done
  return 1
}

# Stop the worker first so SIGTERM can finish active jobs, then point current at the release.
activate() {
  local release="$1"
  local previous
  previous="$(current_dir)"
  if [ ! -f "$ENV_FILE" ]; then
    echo "missing env file $ENV_FILE" >&2
    exit 1
  fi
  backup_runtime
  ln -sfn "$release" "$ROOT/current"
  install_units "$release"
  systemctl stop "$WORKER_UNIT" || true
  systemctl start "$WORKER_UNIT"
  sed -i 's/\r$//' "$release/deploy/restart-api.sh"
  bash "$release/deploy/restart-api.sh" "$release"
  if ! wait_healthy; then
    echo "health check failed; restoring ${previous:-previous units}" >&2
    restore_runtime "$previous"
    exit 1
  fi
  if ! install_nginx "$release"; then
    echo "nginx reload failed; restoring ${previous:-previous units}" >&2
    restore_runtime "$previous"
    exit 1
  fi
}

list_releases() {
  if [ ! -d "$ROOT/releases" ]; then
    return 0
  fi
  find "$ROOT/releases" -mindepth 1 -maxdepth 1 -type d -printf '%f\n' | sort -r
}

# Newest name first. Never delete the directory current points at.
prune() {
  local live name
  live="$(basename "$(current_dir)")"
  local -a names=()
  local path
  while IFS= read -r path; do
    [ -n "$path" ] || continue
    names+=("$path")
  done < <(list_releases)
  local i=0
  for name in "${names[@]}"; do
    i=$((i + 1))
    if [ "$i" -le "$KEEP" ]; then
      continue
    fi
    if [ "$name" = "$live" ]; then
      continue
    fi
    rm -rf "$ROOT/releases/$name"
  done
}

publish() {
  local src="$1"
  local stamp dest
  stamp="$(date -u +%Y%m%dT%H%M%S)"
  dest="$ROOT/releases/0.1.0+$stamp"
  mkdir -p "$ROOT/releases" "$dest"
  tar -C "$src" \
    --exclude=node_modules \
    --exclude=.git \
    --exclude=.gitnexus \
    --exclude=./assets \
    --exclude=./assets/* \
    --exclude=releases \
    --exclude=deploy/.env \
    -cf - . | tar -C "$dest" -xf -
  printf '{"version":"0.1.0","release":"0.1.0+%s"}\n' "$stamp" > "$dest/release.json"
  (
    cd "$dest"
    CI=1 pnpm install --frozen-lockfile=false --filter @vertexidea/api...
    CI=1 pnpm install --frozen-lockfile=false --filter @vertexidea/web...
    VITE_APP_RELEASE="0.1.0+$stamp" pnpm --filter @vertexidea/web exec vite build
  )
  activate "$dest"
  prune
  echo "published 0.1.0+$stamp"
}

rollback() {
  local live
  live="$(basename "$(current_dir)")"
  if [ -z "$live" ]; then
    echo "no current release" >&2
    exit 1
  fi
  local -a names=()
  local path
  while IFS= read -r path; do
    [ -n "$path" ] || continue
    names+=("$(basename "${path%/}")")
  done < <(list_releases)
  local i=0 target=""
  for name in "${names[@]}"; do
    if [ "$name" = "$live" ]; then
      if [ $((i + 1)) -lt "${#names[@]}" ]; then
        target="${names[$((i + 1))]}"
      fi
      break
    fi
    i=$((i + 1))
  done
  if [ -z "$target" ]; then
    echo "no older release to roll back to" >&2
    exit 1
  fi
  activate "$ROOT/releases/$target"
  echo "rolled back to $target"
}

cmd="${1:-}"
case "$cmd" in
  publish)
    [ "${2:-}" ] || usage
    publish "$2"
    ;;
  rollback)
    rollback
    ;;
  *)
    usage
    ;;
esac
