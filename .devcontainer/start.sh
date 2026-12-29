#!/usr/bin/env bash
# Updates the demo store to the latest code, then leaves it running on port 3000.
set -euo pipefail

# Demo stores created before DEMO_MODE existed still need Demo pay.
grep -q '^DEMO_MODE=' .env || echo 'DEMO_MODE="true"' >> .env

git pull --ff-only || echo "Could not update the code, using what is here"
if [ "$(git rev-parse HEAD)" != "$(cat .git/built-commit 2>/dev/null)" ]; then
  # Keeps existing orders and accounts: this adds new columns, it does not reseed.
  if npm ci && npx prisma db push && npm run build; then
    git rev-parse HEAD > .git/built-commit
  else
    echo "Update failed, starting the last working build"
  fi
fi

nohup setsid npm start > /tmp/jersey-store.log 2>&1 < /dev/null &
for _ in $(seq 60); do
  if curl -fs -o /dev/null http://localhost:3000; then
    echo "Store is running on port 3000"
    exit 0
  fi
  sleep 1
done
tail -n 30 /tmp/jersey-store.log
exit 1
