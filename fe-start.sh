#!/usr/bin/env bash
set -euo pipefail

if [ -f .env ]; then
  set -a
  # shellcheck disable=SC1091
  source .env
  set +a
fi

if [ ! -d frontend/node_modules ]; then
  pnpm --dir frontend install
fi

printf 'Starting frontend...\n  Frontend URL: http://localhost:5173  <-- open this in your browser\n  API proxy:    http://localhost:5173/api -> http://localhost:%s/api\n\n' "${PORT:-8080}"

exec pnpm --dir frontend dev
