#!/usr/bin/env bash
# Run Row-Bot admin console with Telegram env vars from ./.env
# Usage:  ./run.sh
set -euo pipefail

cd "$(dirname "$0")"

# Load .env into the environment (auto-export), then stop auto-export.
if [ -f .env ]; then
  set -a
  # shellcheck disable=SC1091
  . ./.env
  set +a
else
  echo "WARN: .env not found — Telegram credentials will be missing." >&2
fi

# Activate the project virtualenv and launch the managed admin server.
# shellcheck disable=SC1091
source .venv/bin/activate
exec python launcher.py --no-open --port 8080
