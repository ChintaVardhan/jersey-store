#!/usr/bin/env bash
# Starts the built store on port 3000 and leaves it running.
set -euo pipefail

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
