#!/bin/sh
# Start the production standalone build locally with NO env keys (engine-only mode).
# Usage: sh scripts/serve.sh [port]
set -e
cd "$(dirname "$0")/.."
PORT="${1:-3000}"
pkill -f "[n]ext-server" 2>/dev/null || true; sleep 1
rm -rf .next/standalone/public .next/standalone/.next/static
cp -r public .next/standalone/public
cp -r .next/static .next/standalone/.next/static
(env -i PATH="$PATH" HOME="$HOME" NODE_ENV=production PORT="$PORT" HOSTNAME=127.0.0.1 setsid nohup node .next/standalone/server.js > /tmp/medsupply-server.log 2>&1 &)
sleep 2
