# ADR-002 — Backend language and runtime

- **Status**: Proposed
- **Date**: 2026-11-09
- **Author**: Julien (CI/CD & backend)
- **Related issue**: #2 Backend benchmark — compare Node.js/TypeScript, Go and alternatives

## Context

The brief leaves the stack free but requires it to be justified. It also sets one rule above all others for the defense: "each member must be able to explain any part of the code".

What the backend must do, from the brief:

| Requirement | Consequence for the stack |
| --- | --- |
| Realtime server (WebSocket, WebRTC or equivalent) linking the console and the phones of a room | Mature WebSocket server library needed |
| Up to 8 players per room, several rooms in parallel on the same server | Many long-lived connections on one process |
| Under 100 ms between a controller press and the reaction on screen | Low, stable relay latency |
| The SDK (screen side and controller side) and the three games run in the browser, on top of JavaScript game libraries (Phaser, PixiJS, Three.js…) | The SDK and games are JavaScript/TypeScript whatever the backend language |
| Reconnection, host change, server-side action validation, automatic closing of idle rooms | Message types shared between server and SDK must stay in sync |

Constraints from earlier decisions:

- **Hosting (ADR-007)**: Render Free, which provides **0.1 CPU and 512 MB of RAM**. CPU efficiency decides how many rooms fit.
- **Tooling (ADR-008)**: Vitest, Biome, `tsc`, Playwright and load bots, all from the TypeScript ecosystem.

Team skills (3 members):

| Member | JavaScript / TypeScript | Python | Go | Epitech curriculum (C, C++, Haskell) |
| --- | --- | --- | --- | --- |
| Julien | Yes (Node.js) | Yes | No | Yes |
| Bradley | Yes | Basics | No | Yes |
| Nathan | Yes | Basics | No | Yes |

## Options considered

| Option | Prototyped | Notes |
| --- | --- | --- |
| **TypeScript on Node.js** (`ws`) | Yes | Default JavaScript server runtime |
| **TypeScript on Bun**, two variants: same `ws` code as Node, and Bun's native `Bun.serve` WebSocket API | Yes | Alternative JavaScript runtime that runs TypeScript directly |
| **Go** (`coder/websocket`) | Yes | Compiled, goroutines, low memory |
| **Python** (`websockets`, asyncio) | Yes | Known by Ju, basics for the others |
| Rust, Elixir (Phoenix Channels), Java/Kotlin, C++ | No | Strong realtime options, but nobody in the team knows them: they fail the main criterion before any measurement |

## Measurements

Benchmark kit: `tools/backend-bench/`. Raw output: `tools/backend-bench/results-2026-11-09.txt`.

The same room relay server was written in each language with the same protocol (create room, join, input, vibrate) and the same rules (8 players max, error on unknown room). Each implementation is idiomatic and untuned. The load bots from ADR-008 drive it: one bot console per room, 8 bot phones, each phone sending 10 inputs per second. Latency is the full path phone → server → console → server → phone.

Versions: Node.js 22.23, Bun 1.4.4, Go 1.24.7, Python 3.13 with websockets 17.4. To compare CPU fairly, each server was pinned to one CPU and the bots to another. Runs lasted 20 s. The table shows the last of three full runs; the two others gave the same ranking.

### Under load

| Server | 100 rooms (900 sockets): median / p95 / p99 | CPU | Peak RAM | 250 rooms (2,250 sockets): median / p95 / p99 | CPU | Peak RAM |
| --- | --- | --- | --- | --- | --- | --- |
| Node.js + TS (`ws`) | 1.0 / 3.5 / 8.8 ms | 24% | 90 MB | 1.9 / 7.8 / 14.3 ms | 49% | 109 MB |
| Bun, same `ws` code | 0.7 / 2.3 / 13.9 ms | 16% | 49 MB | 1.4 / 5.7 / 15.0 ms | 36% | 67 MB |
| Bun, native API | 0.6 / 2.0 / 6.4 ms | 13% | 31 MB | 1.2 / 5.3 / 12.4 ms | 31% | 33 MB |
| Go (`coder/websocket`) | 5.1 / 20.5 / 28.7 ms | 28% | 67 MB | 7.6 / 37.8 / 61.0 ms | 64% | 156 MB |
| Python (`websockets`) | 59.9 / 158.2 / 254.9 ms | 73% | 195 MB | Saturated: median 7.9 s, 71% of inputs unanswered | 111% | 454 MB |

CPU is a percentage of one core. No server had connection errors.

### At rest and code size

| Server | Startup | Idle RAM | Lines of code (no blanks or comments) |
| --- | --- | --- | --- |
| Node.js + TS | 148 ms | 70 MB | 84 |
| Bun, same `ws` code | 47 ms | 27 MB | 84 (same file) |
| Bun, native API | 24 ms | 17 MB | 85 |
| Go | 11 ms | 7 MB | 148 |
| Python | 87 ms | 24 MB | 81 |

### Rough capacity on Render Free (0.1 CPU)

Linear extrapolation from the CPU column at 100 rooms, at 10 inputs per second per phone. It is an order of magnitude, not a promise: real games send more or fewer messages, and the real server does more work per message.

| Server | Rooms of 8 players on 0.1 CPU |
| --- | --- |
| Bun, native API | ~75 |
| Bun, same `ws` code | ~60 |
| Node.js + TS | ~40 |
| Go (one core, untuned) | ~35 |
| Python | ~14 |

### Reading

- **Every JavaScript/TypeScript option and Go stay far below the 100 ms budget** at 250 rooms, which is well beyond what the demo needs. Raw speed does not separate them for this project.
- **Go's latency was the highest of the three compiled or JIT options.** This implementation was untuned (one mutex for all rooms, generic JSON maps) and limited to one core. Go's main strength, using many cores, cannot show on a 0.1 CPU free instance anyway.
- **Python saturated** between 100 and 250 rooms and already had a p99 of 255 ms at 100 rooms. It could be improved (faster event loop and JSON library), but it starts from the furthest point.
- **Bun used about 1.5 times less CPU and 1.8 times less RAM than Node with the exact same code.** Bun's documentation claims "7x more messages per second than Node.js + ws" on a simple chatroom; our room server shows a much smaller, but real, gain.
- **Go needs about 75% more code** for the same behaviour (148 lines against 84), mostly explicit concurrency: one goroutine per connection for writes, channels, a mutex. Each of these concepts would have to be explained at the defense.

## Decision (proposed)

**TypeScript on Node.js 26 LTS, with the `ws` library.**

1. **Explainability**: all three members already know JavaScript/TypeScript. Nobody knows Go. Two members only have basic Python.
2. **One language across the whole project**: the SDK and the games must be JavaScript/TypeScript because they run in the browser. A TypeScript server lets the server and the SDK import the same message types from a shared package. A protocol change then breaks the build instead of failing silently at runtime.
3. **Performance is sufficient**: 1.9 ms median and 7.8 ms p95 at 250 rooms.
4. **Fits the tooling of ADR-008**: Vitest, Biome, `tsc`, Playwright and the bots all run on Node.js.
5. **Node.js 26** is the current LTS line (LTS since October 2026). The Node.js project states that production applications should only use Active or Maintenance LTS releases.

**Bun stays a measured fallback, not the default.** The server code will only use `ws` and standard Node.js APIs, so the same code also runs on Bun (measured above). If the load tests on Render's 0.1 CPU show that CPU is the limit, switching runtime means changing the Docker base image, not the code. Bun's native API is faster still, but it would tie the code to Bun.

The choice of realtime library on top of `ws` (raw messages, Socket.IO or similar) and the message protocol belong to the realtime protocol ADR.

## Consequences

Positive:

- Every member can read and explain every part of the code: one language everywhere.
- Shared protocol types between server, SDK screen side and SDK controller side.
- One toolchain (npm, Vitest, Biome, `tsc`) for the whole repository.
- Runtime switch to Bun available without a rewrite.

Negative, with mitigations:

| Risk | Mitigation |
| --- | --- |
| Node uses more CPU and RAM than Bun or Go (estimate: ~40 rooms on 0.1 CPU at 10 inputs/s per phone) | Enough for the demo. The real load tests (issue for load testing) measure the real server on Render; if CPU is the limit, switch the runtime to Bun. |
| One Node.js process uses one core | Irrelevant on 0.1 CPU. If the project ever needs more, run several processes behind sticky sessions. |
| TypeScript types are erased at runtime: messages from phones are untrusted | Validate every incoming message against a schema on the server (part of the "server-side action validation" requirement). |
| Event-loop blocking (heavy computation in a handler) delays every room | Keep game logic small per message; measure event-loop lag in the dev mode latency display. |
| Measurements were taken on one 2-CPU machine with bots and server side by side | Rankings were stable over three runs; absolute numbers will be re-measured on the real server. |

## Sources (official pages)

- [Node.js — Releases (LTS status, production guidance)](https://nodejs.org/en/about/previous-releases)
- [Node.js — 26.0.0 release (LTS from October 2026)](https://nodejs.org/en/blog/release/v26.0.0)
- [ws — Node.js WebSocket library](https://github.com/websockets/ws)
- [Bun — WebSockets (performance claim vs Node.js + ws)](https://bun.com/docs/runtime/http/websockets)
- [coder/websocket — Go WebSocket library](https://github.com/coder/websocket)
- [websockets — Python library documentation](https://websockets.readthedocs.io/)
- [Render — Compute plans (Free: 0.1 CPU, 512 MB)](https://render.com/docs/compute-plans)
