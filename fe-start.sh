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

exec pnpm --dir frontend dev
