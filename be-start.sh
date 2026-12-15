#!/usr/bin/env bash
set -euo pipefail

if [ -f .env ]; then
  set -a
  # shellcheck disable=SC1091
  source .env
  set +a
fi

BACKEND_URL="http://localhost:${PORT:-8080}"
printf 'Starting backend...\n  Backend URL:  %s\n  Health check: curl -s %s/api/user-documents\n\n' "${BACKEND_URL}" "${BACKEND_URL}"

exec mvn -f backend/pom.xml compile exec:java
