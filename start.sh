#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# Ada Analysis & Test Generation Tool — single-command launcher
#
# Usage:
#   ./start.sh          # start both backend + frontend
#   ./start.sh --setup  # install all deps first, then start
# ─────────────────────────────────────────────────────────────────────────────

set -e

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND="$ROOT/backend"
FRONTEND="$ROOT/frontend"

BACKEND_PORT=8001
FRONTEND_PORT=5173

# ── Colours ───────────────────────────────────────────────────────────────────
CYAN="\033[0;36m"
MAGENTA="\033[0;35m"
GREEN="\033[0;32m"
YELLOW="\033[1;33m"
RED="\033[0;31m"
RESET="\033[0m"

log()  { echo -e "${GREEN}[start.sh]${RESET} $*"; }
info() { echo -e "${YELLOW}[start.sh]${RESET} $*"; }
err()  { echo -e "${RED}[start.sh]${RESET} $*" >&2; }

# ── Optional setup ─────────────────────────────────────────────────────────────
if [[ "$1" == "--setup" ]]; then
  log "Installing Python dependencies..."
  pip3 install -r "$BACKEND/requirements.txt"

  log "Installing frontend npm dependencies..."
  (cd "$FRONTEND" && npm install)

  log "Installing root npm dependencies (concurrently)..."
  (cd "$ROOT" && npm install)

  log "Setup complete. Starting..."
fi

# ── Check node_modules ────────────────────────────────────────────────────────
if [[ ! -d "$ROOT/node_modules" ]]; then
  info "Root node_modules not found — running npm install..."
  (cd "$ROOT" && npm install)
fi

if [[ ! -d "$FRONTEND/node_modules" ]]; then
  info "Frontend node_modules not found — running npm install in frontend/..."
  (cd "$FRONTEND" && npm install)
fi

# ── Kill any existing processes on our ports ──────────────────────────────────
for PORT in $BACKEND_PORT $FRONTEND_PORT; do
  PID=$(lsof -ti tcp:$PORT 2>/dev/null || true)
  if [[ -n "$PID" ]]; then
    info "Port $PORT in use (PID $PID) — killing..."
    kill -9 $PID 2>/dev/null || true
    sleep 0.5
  fi
done

# ── Trap to kill both children on Ctrl+C ─────────────────────────────────────
cleanup() {
  echo ""
  log "Shutting down..."
  kill "$BACKEND_PID" "$FRONTEND_PID" 2>/dev/null || true
  wait "$BACKEND_PID" "$FRONTEND_PID" 2>/dev/null || true
  log "Done."
  exit 0
}
trap cleanup SIGINT SIGTERM

# ── Start backend ─────────────────────────────────────────────────────────────
echo ""
echo -e "${CYAN}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${RESET}"
echo -e "${CYAN}  Ada Analysis & Test Generation Tool  v2.1.0${RESET}"
echo -e "${CYAN}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${RESET}"
echo ""

log "Starting backend  → http://localhost:$BACKEND_PORT"
(
  cd "$BACKEND"
  python3 -m uvicorn server:app \
    --host 0.0.0.0 \
    --port $BACKEND_PORT \
    --reload \
    2>&1 | sed "s/^/$(echo -e "${CYAN}[BACKEND]${RESET}") /"
) &
BACKEND_PID=$!

# Give the backend a moment to start
sleep 1

# ── Start frontend ────────────────────────────────────────────────────────────
log "Starting frontend → http://localhost:$FRONTEND_PORT"
(
  cd "$FRONTEND"
  npm run dev 2>&1 | sed "s/^/$(echo -e "${MAGENTA}[FRONTEND]${RESET}") /"
) &
FRONTEND_PID=$!

echo ""
echo -e "${GREEN}Both services started.${RESET}"
echo -e "  Backend  → ${CYAN}http://localhost:$BACKEND_PORT${RESET}  (API docs: ${CYAN}http://localhost:$BACKEND_PORT/docs${RESET})"
echo -e "  Frontend → ${MAGENTA}http://localhost:$FRONTEND_PORT${RESET}"
echo ""
echo -e "Press ${YELLOW}Ctrl+C${RESET} to stop both."
echo ""

# ── Wait for either process to exit ──────────────────────────────────────────
wait -n "$BACKEND_PID" "$FRONTEND_PID" 2>/dev/null || true
cleanup
