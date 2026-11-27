# hosting-bench

Test kit for the EpiAirConsole hosting benchmark (see `docs/adr/ADR-007-realtime-server-hosting.md`).

It contains a minimal WebSocket echo server (it sends every received message back) and a script that measures it remotely. It is not the project's real server: it only exists to test a hosting provider.

## Contents

| File | Role |
| --- | --- |
| `server.js` | HTTP + WebSocket echo server, `/health` route |
| `Dockerfile` | Server Docker image (Node 22 Alpine, non-root user) |
| `bench.js` | Measurement script, run from your machine |
| `results-2026-11-01.txt` | Raw output of the Render Free run (Frankfurt) |

## Run locally

```bash
npm install
npm start                                   # server on http://localhost:3000
node bench.js rtt http://localhost:3000     # in a second terminal
```

## The 4 measurements

Replace `<URL>` with the address given by the provider, e.g. `https://hosting-bench.onrender.com`.

| Command | What it measures | Threshold | Duration |
| --- | --- | --- | --- |
| `node bench.js rtt <URL>` | Message round trip (median, p95) | < 60 ms median | ~1 min |
| `node bench.js load <URL>` | 50 simulated players for 60 s | 0 errors | 1 min |
| `node bench.js soak <URL>` | One connection held for 30 min | 0 drops | 30 min |
| `node bench.js cold <URL>` | Wake-up time after sleep | < 60 s | run after 20 min without traffic |

Options: `--count=1000`, `--clients=50`, `--seconds=60`, `--minutes=30`.

For `cold`, the "server uptime" line must be low (a few seconds): that proves the server was actually asleep. Otherwise, retry later.

Run `rtt` and `load` twice: once over Wi-Fi, once over a 4G hotspot. To save the output to a file as well, append `| tee -a results.txt` to the command.
