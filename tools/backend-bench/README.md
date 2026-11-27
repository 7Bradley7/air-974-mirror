# backend-bench

Reproducible benchmark behind `docs/adr/ADR-002-backend-stack.md`.

The same room relay server (create room, join, input, vibrate; 8 players max) is written in four languages and measured with the same load bots. It is throwaway code, not the project server.

| Path | Server |
| --- | --- |
| `node/server.ts` | TypeScript on Node.js, `ws` library (also run on Bun as `bun-ws`) |
| `bun/server.ts` | TypeScript on Bun, native `Bun.serve` WebSocket API |
| `go/main.go` | Go, `coder/websocket` |
| `python/server.py` | Python asyncio, `websockets` |
| `load/bots.mjs` | Load bots (same as `tools/tooling-bench`) |
| `scripts/measure.sh` | Starts each server, runs the bots, reports latency, CPU and RAM |
| `results-2026-11-09.txt` | Raw results used in the ADR |

## Requirements

Linux with at least 2 CPUs (the script pins the server and the bots to different CPUs with `taskset` and reads `/proc`), plus:

- Node.js 22 or later
- Bun 1.4 or later
- Go 1.24 or later
- Python 3.12 or later

## Run

```bash
npm install
pip install -r requirements.txt
npm run measure                      # ~5 min: builds, then measures every server at 100 and 250 rooms
```

Only some servers, or other loads:

```bash
SERVERS="node bun-ws" bash scripts/measure.sh 100 250
SECONDS_PER_RUN=30 RATE=20 bash scripts/measure.sh 50
```

Compare servers on the same machine; absolute numbers depend on the hardware.
