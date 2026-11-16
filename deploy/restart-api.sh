#!/usr/bin/env bash
# Restart vertexidea-api without leaving :3001 closed.
#
# The socket unit keeps the listen fd. systemd queues new connections until
# the next process accept()s them. The first cutover SIGKILLs the old process:
# that build closes the port on SIGTERM and then waits out TimeoutStopSec.
#
#   bash deploy/restart-api.sh /opt/vertexidea
set -euo pipefail

ROOT="${1:-/opt/vertexidea}"
UNIT="${VERTEXIDEA_API_UNIT:-vertexidea-api}"
SOCKET="${VERTEXIDEA_API_SOCKET:-vertexidea-api.socket}"
DROPIN_DIR="/etc/systemd/system/${UNIT}.service.d"
DROPIN="${DROPIN_DIR}/socket.conf"

install_files() {
  sed 's/\r$//' "$ROOT/deploy/vertexidea-api.socket" > "/etc/systemd/system/${SOCKET}"
  mkdir -p "$DROPIN_DIR"
  sed 's/\r$//' "$ROOT/deploy/vertexidea-api.service.d/socket.conf" > "$DROPIN"
}

write_kill_dropin() {
  mkdir -p "$DROPIN_DIR"
  cat > "$DROPIN" <<'EOF'
[Service]
KillSignal=SIGKILL
TimeoutStopSec=2
EOF
}

if [[ ! -f "$ROOT/deploy/vertexidea-api.socket" ]]; then
  echo "missing $ROOT/deploy/vertexidea-api.socket" >&2
  exit 1
fi

if systemctl is-active --quiet "$SOCKET"; then
  install_files
  systemctl daemon-reload
  systemctl restart "$UNIT"
  exit 0
fi

# Running process is the pre-socket build. SIGTERM makes it drop :3001 and hang.
write_kill_dropin
systemctl daemon-reload
systemctl stop "$UNIT" || true
systemctl reset-failed "$UNIT" || true
install_files
systemctl daemon-reload
systemctl enable --now "$SOCKET"
systemctl start "$UNIT"
