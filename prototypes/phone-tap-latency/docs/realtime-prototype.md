# Prototype (issue #9): phone press → screen reaction, with latency measurement

- **Issue**: #9 — Prototype: phone tap reaches the screen with latency measurement
- **Location**: `prototypes/phone-tap-latency/` (self-contained, kept apart from the real project structure)
- **Date**: 2026-11-21
- **Author**: Julien (CI/CD & backend)
- **Applies**: ADR-001 (realtime transport), ADR-002 (backend stack), ADR-007 (hosting), ADR-008 (tooling)

## Goal

Prove, before building the real platform, that the chosen stack meets the brief's core
requirement: **under 100 ms between a press on the controller and the reaction on screen,
on a local network**, and that the latency can be **measured and shown in developer mode**.

The slice is deliberately thin: one console, up to 8 phones, two buttons, one visual reaction.
Everything else (reconnection, host change, idle rooms, QR code, SDK packaging) comes in later
issues, on top of this base.

## What was built

```
 Phone (controller.html)            Server (Node + ws)               Console (console.html)
 ───────────────────────            ──────────────────               ──────────────────────
 tap A ── input{seq,button} ──────▶ validate, check role ──────────▶ tile flashes
   │                                 route to the room's console       │
   │                                                                   │ wait for the frame
   │                                                                   ▼ to be painted
 RTT = now − pressedAt ◀── ack{seq} ◀── route to the player ◀──── ack{playerId,seq}
 shown: last / median / p95                                     shows each phone's last RTT
```

| File                     | Role                                                              |
| ------------------------ | ----------------------------------------------------------------- |
| `src/shared/protocol.ts` | Message types and validation, imported by server **and** browser  |
| `src/shared/latency.ts`  | Rolling window: last, median, p95                                 |
| `src/server/rooms.ts`    | Room rules (codes, 8 players max), no network code: unit-testable |
| `src/server/server.ts`   | HTTP (pages, `/health`) + WebSocket `/ws`, message routing        |
| `src/web/console.ts`     | Creates a room, shows the code, reacts, acks after paint          |
| `src/web/controller.ts`  | Joins, sends presses, measures and shows the round trip           |
| `src/tools/bot-phone.ts` | Simulated phone for measuring without a real one                  |

## Why it is built this way

### Transport: raw `ws` + the browser's native `WebSocket` (ADR-001)

ADR-001 chose raw WebSocket for its tail latency, its footprint on Render Free and because the
SDK then has no client dependency. The prototype follows it literally:

- server: `ws` only, `perMessageDeflate` off (default) — compressing ~100-byte messages costs CPU
  on 0.1 vCPU and adds latency for nothing; `ws` also disables Nagle (`TCP_NODELAY`) by default,
  so small messages leave immediately;
- browser: `new WebSocket(...)`, wrapped in a 30-line `Connection` class that is the seed of
  the future SDK client;
- protocol: the `create`, `join`, `input` messages and events to the console listed in ADR-001,
  plus an `ack` used for the measurement. `resume` arrives with the reconnection issue.

### One language, shared types (ADR-002)

`src/shared/protocol.ts` is compiled twice: once for Node (`tsconfig.server.json` → `dist/`)
and once for the browser (`tsconfig.web.json` → `public/js/`). If a message changes, both
sides stop compiling until they are updated. The pages use no framework and no bundler:
`tsc` with relative `.js` imports produces ES modules the browser loads directly. This keeps
the prototype independent from the front-end framework chosen in ADR-003; the real console
and controller will be built with that framework, while the WebSocket client (the future SDK)
stays framework-free so game developers can use it with any library.

ADR-002 also says that **messages from phones are untrusted**: `parseClientMessage` checks
every field (types, lengths, ranges, known buttons) and rebuilds a clean object. On top of
that, the server checks the **role** of the socket: a phone cannot send `ack`, a console
cannot send `input`, nobody can `join` twice. Messages over 1 KB are refused by `ws`
(`maxPayload`). Validation is hand-written (≈60 lines) rather than a schema library: four
messages do not justify a dependency, and every line can be explained at the defense.

### Hosting-ready (ADR-007)

- `PORT` from the environment, `/health` for Render and the warm-up workflow;
- multi-stage `Dockerfile` on `node:26-alpine`, `compose.yaml` for the one-command local run;
- the server serves the pages itself (same origin, no CORS, one port on the LAN). When the
  pages move to a CDN, `?server=wss://…/ws` points them to the Render server without code
  changes.

### Tooling (ADR-008)

Vitest (unit + integration), Biome (lint + format, a11y rules, promise rules), `tsc` (TS 7),
Playwright (1 console + 3 emulated phones in one test), and a first custom bot.
`npm run ci` runs what the CI pipeline will run.

## How the latency is measured, and why this way

**The problem**: the brief's latency is _press on the phone → reaction on the TV_. The two
devices have different clocks, not synchronised to the millisecond, so subtracting a phone
timestamp from a console timestamp gives a meaningless number.

**The solution: a round trip measured by one clock, the phone's.**

1. `pressedAt` = `event.timeStamp` of the `pointerdown`: the moment the browser received the
   touch, on the same clock as `performance.now()`. It includes the time before our handler
   ran. `pointerdown` rather than `click`, because `click` fires on release and some mobile
   browsers delay it.
2. The phone sends `input{seq}` and keeps `seq → pressedAt` locally. **The timestamp never
   leaves the phone.**
3. The console draws the reaction, then sends `ack` **only after the frame is painted**:
   `requestAnimationFrame` runs just before the paint; a `setTimeout(0)` queued inside it
   runs just after. Acking on receipt would hide up to one frame (~16 ms at 60 Hz).
4. The phone receives `ack{seq}`: `RTT = performance.now() − pressedAt`.

**Reading the number**: the RTT = press → server → console → _pixels on screen_ → server →
phone. The return trip only adds time, so **RTT is an upper bound of the brief's latency**.
If the RTT is under 100 ms, the requirement is met, with margin. As an estimate, the one-way
latency is about RTT minus one network leg (≈ RTT/2 + rendering time).

**Developer mode display** (brief requirement): the phone shows last / median / p95 over the
last 100 presses, the number of lost presses, and the network-only p95 (p95 turns orange at ≥ 100 ms); each phone sends its last RTT inside its next
`input`, so the console shows every player's latency on their tile. Median and p95 rather
than the mean: players feel the slow presses, and ADR-001/002 already reason in percentiles.

## Results (2026-11-21)

### Loopback (server, console in headless Chrome and bots on one machine)

| Scenario | Presses | Median | p95 | p99 | Max |
| --- | --- | --- | --- | --- | --- |
| Bot phone, 10 presses/s, 10 s | 99/99 acked | 10.6 ms | 19.5 ms | 23.6 ms | 23.6 ms |
| Bot phone, 30 presses/s, 8 s | 241/241 acked | 9.4 ms | 18.2 ms | 19.3 ms | 25.3 ms |
| Playwright e2e: iPhone 15, Pixel 7, Galaxy S9+ | 3/3 | all < 100 ms (asserted) | | | |

Network relay on loopback is ~1 ms (ADR-001). Most of the time is **waiting for the console's
next frame** (0–16.7 ms at 60 Hz): the measurement captures the rendering, as intended.

### Home Wi-Fi, real phone, server on the laptop (first version, no keep-alive)

| Scenario | Median | p95 | Lost |
| --- | --- | --- | --- |
| Real phone, manual taps | ~56 ms | **158 ms** | not counted yet |
| Bot on the laptop, 2 presses/s, 30 s (console open on the laptop) | 6.4 ms | 7.2 ms | **15 of 59** |

Two findings:

1. **The p95 misses the target, and the spikes come from the phone's Wi-Fi.** The bot runs on
   the laptop and never goes through Wi-Fi: its p95 is 7 ms, so the server and the console are
   not the cause. The pattern (good median, +100 ms spikes) matches Wi-Fi power saving: an idle
   phone puts its Wi-Fi chip to sleep and wakes it every ~100 ms, so a press or an ack arriving
   during the sleep waits.
2. **Presses could be lost silently.** The console acked from `requestAnimationFrame`, which a
   hidden tab (minimised, behind the terminal) never runs: no paint, no ack. Unacked presses
   were simply missing from the statistics, which made them look better than reality.

### Fixes

| Problem | Fix | Check |
| --- | --- | --- |
| Wi-Fi sleep spikes | The controller sends a `ping` every 100 ms while it is on screen; the server answers `pong`. The chip stays awake. Cost: 10 messages/s per phone, the load already measured in ADR-001/002 (25% CPU, 90 MB at 100 rooms). Pings stop when the page is hidden, to save battery. `?keepalive=0` disables it for comparison. | **To measure on the real phone** (below) |
| Lost acks on a hidden console | When the tab is hidden, the console acks immediately (nothing is painted anyway). | Simulated hidden tab with frozen `requestAnimationFrame`: 15/15 acked |
| Losses invisible in the stats | The controller counts presses with no ack after 5 s (**Lost**); the bot prints `lost`. | Unit + e2e tests |
| Network and rendering mixed in one number | `pong` gives a **Network p95** (phone ↔ server only) next to the full round trip. | e2e test |

### Still to measure

- Home Wi-Fi with keep-alive on, then off (`?keepalive=0`), 100 taps each: median, p95, lost.
- School Wi-Fi (defense conditions), or a phone hotspot if the school isolates devices.
- Console against the Render server (≈ 28 ms network RTT measured in ADR-007): the displayed
  round trip will include two internet legs; the target applies to the local network.

## Out of scope, and where it goes next

| Missing here                                                                    | Follow-up                                       |
| ------------------------------------------------------------------------------- | ----------------------------------------------- |
| Reconnection: seat held 30 s, `resume`, snapshot, heartbeat every 5 s (ADR-001) | Reconnection issue — port `reconnect.mjs` tests |
| Host change, idle rooms closed automatically                                    | Room lifecycle issue                            |
| QR code on the console                                                          | Console lobby issue                             |
| `?dev=1` toggle, message log, controller simulator                              | Developer mode issue (SDK)                      |
| Shared package `packages/protocol` + SDK split (monorepo)                       | SDK skeleton issue                              |
| Multi-room load test on Render                                                  | Load test issue (bots in `tools/load/`)         |
| Name filtering (brief: text filtering)                                          | Validation issue                                |
