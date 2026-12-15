#!/usr/bin/env bash
set -euo pipefail

if [ -f .env ]; then
  set -a
  # shellcheck disable=SC1091
  source .env
  set +a
fi

echo "Starting PostgreSQL (docker compose)..."
docker compose up -d
echo "  Postgres:     localhost:${POSTGRES_PORT:-5432} (db: ${POSTGRES_DB:-fireup})"
echo

echo "Waiting for PostgreSQL to accept connections..."
for _ in {1..30}; do
  if docker compose exec -T postgres pg_isready -U "${POSTGRES_USER:-fireup}" -d "${POSTGRES_DB:-fireup}" >/dev/null 2>&1; then
    break
  fi
  sleep 1
done

BE_PID=""
FE_PID=""

cleanup() {
  trap - INT TERM EXIT
  if [ -n "${FE_PID}" ] && kill -0 "${FE_PID}" 2>/dev/null; then
    kill "${FE_PID}" 2>/dev/null || true
  fi
  if [ -n "${BE_PID}" ] && kill -0 "${BE_PID}" 2>/dev/null; then
    kill "${BE_PID}" 2>/dev/null || true
  fi
  wait 2>/dev/null || true
}

trap cleanup INT TERM EXIT

BACKEND_URL="http://localhost:${PORT:-8080}"
echo
echo "Starting backend and frontend:"
echo "  Frontend:  http://localhost:5173  <-- open this in your browser"
echo "  Backend:   ${BACKEND_URL}  (API: ${BACKEND_URL}/api/user-documents)"
echo "  Postgres:  localhost:${POSTGRES_PORT:-5432} (db: ${POSTGRES_DB:-fireup})"
echo "Press Ctrl+C to stop backend and frontend (Postgres keeps running)."
echo

./be-start.sh &
BE_PID=$!

./fe-start.sh &
FE_PID=$!

wait "${BE_PID}" "${FE_PID}"
