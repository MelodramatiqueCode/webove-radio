#!/usr/bin/env bash
# Spustí Vercel dev server s premennými z .env.local.
# Vercel dev sám .env.local pre serverless funkcie nenačíta (projekt je
# prelinkovaný na cloud), preto ich exportujeme manuálne.
set -euo pipefail
cd "$(dirname "$0")/.."

if [ -f .env.local ]; then
  set -a
  # shellcheck disable=SC1091
  source .env.local
  set +a
fi

PORT="${1:-3001}"

# Nájdi vercel binárku (nemusí byť v PATH).
VERCEL_BIN="$(command -v vercel || true)"
if [ -z "$VERCEL_BIN" ]; then
  for cand in "$HOME/.npm-global/bin/vercel" "./node_modules/.bin/vercel"; do
    [ -x "$cand" ] && VERCEL_BIN="$cand" && break
  done
fi
: "${VERCEL_BIN:?vercel CLI sa nenašiel — nainštaluj 'npm i -g vercel'}"

exec "$VERCEL_BIN" dev --listen "$PORT"
