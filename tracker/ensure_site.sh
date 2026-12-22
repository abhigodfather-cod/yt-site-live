#!/usr/bin/env bash
set -euo pipefail

PRIMARY_URL="${1:-${SITE_URL:-}}"
PRIMARY_URL="${PRIMARY_URL%/}"

if [ -n "$PRIMARY_URL" ]; then
  code=$(curl -s -o /dev/null -w "%{http_code}" --max-time 8 "${PRIMARY_URL}/api/state" || echo "000")
  if [ "$code" = "200" ]; then
    echo "Using primary site: ${PRIMARY_URL}/" >&2
    echo "${PRIMARY_URL}/"
    exit 0
  fi
  echo "Primary site ${PRIMARY_URL}/api/state returned HTTP ${code}; starting built-in tracker..." >&2
fi

PORT=3000 nohup node tracker/server.js >/tmp/tracker.log 2>&1 &
for _ in $(seq 1 30); do
  code=$(curl -s -o /dev/null -w "%{http_code}" --max-time 2 "http://127.0.0.1:3000/api/state" || echo "000")
  if [ "$code" = "200" ]; then
    echo "Built-in tracker ready at http://127.0.0.1:3000/" >&2
    echo "http://127.0.0.1:3000/"
    exit 0
  fi
  sleep 0.5
done

echo "Built-in tracker failed to start; log:" >&2
cat /tmp/tracker.log >&2 || true
exit 1
