#!/usr/bin/env bash
# Measures every server with the same load bots.
# Server pinned to CPU 0, bots pinned to CPU 1 (needs 2+ CPUs and taskset).
# Usage: bash scripts/measure.sh [rooms...]   (default: 100 250)
set -u
cd "$(dirname "$0")/.."
LEVELS=${*:-"100 250"}
SECONDS_PER_RUN=${SECONDS_PER_RUN:-20}
RATE=${RATE:-10}
PORT=4400

declare -A CMD=(
  [node]="node node/dist/server.js"
  [bun]="bun bun/server.ts"
  [go]="./go/server"
  [bun-ws]="bun node/dist/server.js"
  [python]="python3 python/server.py"
)

cpu_ticks() { awk '{print $14 + $15}' "/proc/$1/stat"; }
rss_kb() { awk '/VmRSS/ {print $2}' "/proc/$1/status"; }
hwm_kb() { awk '/VmHWM/ {print $2}' "/proc/$1/status"; }
tick=$(getconf CLK_TCK)

start_server() {
  local t0; t0=$(date +%s%N)
  PORT=$PORT GOMAXPROCS=1 taskset -c 0 ${CMD[$1]} >/dev/null 2>&1 &
  PID=$!
  until curl -sf "http://localhost:$PORT/health" >/dev/null; do sleep 0.01; done
  STARTUP_MS=$(( ($(date +%s%N) - t0) / 1000000 ))
}

for name in ${SERVERS:-node bun-ws bun go python}; do
  start_server "$name"
  sleep 1
  echo "== $name: startup ${STARTUP_MS} ms, idle RSS $(( $(rss_kb $PID) / 1024 )) MB"
  kill $PID; wait $PID 2>/dev/null
  for rooms in $LEVELS; do
    start_server "$name"
    c0=$(cpu_ticks $PID)
    out=$(taskset -c 1 node load/bots.mjs "ws://localhost:$PORT" --rooms="$rooms" --players=8 --rate="$RATE" --seconds="$SECONDS_PER_RUN" | tail -1)
    c1=$(cpu_ticks $PID)
    cpu_pct=$(( (c1 - c0) * 100 / tick / SECONDS_PER_RUN ))
    echo "   rooms=$rooms sockets=$(( rooms * 9 )) | $out | server CPU ~${cpu_pct}% of 1 core | peak RSS $(( $(hwm_kb $PID) / 1024 )) MB"
    kill $PID; wait $PID 2>/dev/null
  done
done
