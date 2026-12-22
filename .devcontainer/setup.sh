#!/usr/bin/env bash
# Prepares a demo copy of the store: env file, packages, seeded database, build.
set -euo pipefail

if [ ! -f .env ]; then
  cp .env.example .env
  sed -i "s|^AUTH_SECRET=.*|AUTH_SECRET=\"$(openssl rand -hex 32)\"|" .env
  if [ -n "${CODESPACE_NAME:-}" ]; then
    url="https://${CODESPACE_NAME}-3000.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:-app.github.dev}"
    sed -i "s|http://localhost:3000|${url}|" .env
  fi
fi

# Not `npm ci`: package-lock.json is out of sync with package.json.
npm install --no-package-lock
npm run db:setup
npm run build
