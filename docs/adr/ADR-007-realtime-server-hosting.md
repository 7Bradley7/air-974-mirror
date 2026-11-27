# ADR-007 — Free hosting for the realtime server

- **Status**: Proposed
- **Date**: 2026-11-09 (first draft 2026-10-27, measurements 2026-11-01)
- **Author**: Ju (CI/CD & backend)
- **Related issue**: #6 — Free hosting benchmark (persistent WebSockets, sleep on idle)

## Context

The project brief requires continuous deployment: every merge to `main` updates the console, the controller and the realtime server, all reachable online on a free offering.

Constraints specific to EpiAirConsole:

| Constraint | Why |
| --- | --- |
| Persistent WebSockets | A game lasts 5 to 30 min with one open connection per phone (up to 8, plus the console). |
| Sleep on idle must be controlled | Sleeping during a game means the room is lost. Sleeping between games is acceptable if wake-up is fast. |
| European region | Jury and team are in France: network latency counts against the 100 ms budget. |
| Docker image | The same container runs locally (Docker Compose), in CI and in production. |
| Deploy from GitHub | Automatic CD on merge, secrets stored in GitHub Secrets. |
| Zero cost | No card charged; a verification card is acceptable only if no charge is possible. |

The front end (console and controller) is static: it is hosted separately on a free CDN and is out of scope for this decision.

## Options considered (official pages checked on 2026-11-09)

| Provider | Free offering | WebSocket / sleep behaviour | Docker | Card | Verdict |
| --- | --- | --- | --- | --- | --- |
| **Render** (Free web service) | 750 free instance hours per workspace per month | Spins down after 15 min without inbound traffic, which "includes both HTTP requests and WebSocket messages from existing connections". Spin-up "takes about one minute". Ephemeral filesystem, lost on spin-down. | Yes | Not required (only for overages) | **Chosen** |
| **Northflank** (Sandbox) | 2 services, 2 jobs, 1 database, up to $20/month of resources | "Always on, no sleeping". No horizontal scaling or high availability. | Yes | "No card needed" | **Fallback** |
| **Koyeb** (Free instance) | 1 instance per organization: 512 MB RAM, 0.1 vCPU, 2 GB SSD, Frankfurt or Washington | Scales to zero after 1 h without traffic; "cannot be disabled". Documented as not for production. | Yes | Not stated | Rejected: forced sleep, 0.1 vCPU |
| **Cloudflare Durable Objects** | Workers Free plan: 100,000 requests/day, incoming WebSocket messages billed 20:1 | WebSocket Hibernation: clients stay connected while the object sleeps. Technically ideal. | No (Workers runtime) | No | Rejected: server rewrite outside Node/Docker |
| **Oracle Cloud Always Free** | Ampere A1: 2 OCPUs and 12 GB of memory | Always on, but idle instances "may be reclaimed" (CPU p95, network and memory all under 20% over 7 days) | Yes (VM) | Yes | Rejected: self-managed infra (TLS, reverse proxy, SSH-based CD) and reclamation risk |
| **Heroku** via GitHub Student Pack | $13 USD credit per month for 24 months | A paid dyno funded by the credit does not sleep | Yes | Yes | Option if the student offer is activated |
| **Fly.io** | Free trial only: 7 days or 2 VM hours, machines stop after 5 min; no free allowance after the trial | — | — | — | Excluded |
| **Railway** | $1 of free credit per month (0.5 GB RAM, 1 vCPU per service); one-time $5 trial grant | Not enough for an always-on service | — | — | Excluded |

## Measurements (Render Free, Frankfurt region, November 1, 2026)

A minimal WebSocket echo server (`tools/hosting-bench/`) was deployed as a Docker image on Render Free. Measurements were run from Marseille with `tools/hosting-bench/bench.js`. Raw output: `tools/hosting-bench/results-2026-11-01.txt`.

| Measurement | Method | Threshold | Result | Verdict |
| --- | --- | --- | --- | --- |
| WebSocket RTT | 1,000 round trips on one connection | < 60 ms median | Median 28.3 ms · p95 32.1 ms · max 54.0 ms | OK |
| Load | 50 concurrent clients, 1 msg / 100 ms each, 60 s | 0 errors | 50/50 connected · 23,057 messages · median 28.6 ms · p95 36.2 ms · 0 errors | OK |
| Long-lived connection | 1 connection, 1 msg / 2 s, 30 min | 0 drops | 879 messages, no drop | OK |
| Cold start | First request after spin-down (server uptime 7 s at measurement time) | < 60 s | HTTP /health: 13.5 s · WebSocket open right after: 136 ms | OK |

Reading:

- The network takes about 28 ms round trip, a little over a quarter of the 100 ms budget between a controller press and its effect on screen. More than 70 ms remain for server processing and rendering.
- 50 concurrent clients barely affect latency (median +0.3 ms, p95 +4 ms).
- The 30-minute test confirms what Render documents: incoming WebSocket messages keep the service awake, so it does not spin down during a game.
- The measured wake-up (13.5 s) is better than Render's documented "about one minute", but still noticeable on first access.

Limitations: measurements were taken from a single fixed-line connection, and only Render was measured. A 4G run is still needed for the real case of phone controllers.

## Decision (proposed)

**Realtime server on Render Free (Frankfurt region), Docker image.**

Fallback: Northflank Sandbox. Its official page states it is always on and needs no card, which removes Render's wake-up delay. It was not measured: if the team prefers no sleep at all, run the same `hosting-bench` measurements on Northflank before switching. No code change is needed thanks to the standard container.

Target deployment architecture:

- Realtime server (Node + WebSocket) → Render, Docker image, redeployed automatically on every merge to `main`.
- Console and controller (static) → free CDN with PR previews (Cloudflare Pages, Netlify or Vercel; to be decided in a front-end ADR).
- Database (accounts, scores) → external free managed Postgres (Neon or equivalent), so data does not depend on Render's ephemeral filesystem.

## Consequences

Positive:

- Zero cost, no card, same Docker deployment as local.
- Measured network latency of ~28 ms, compatible with the brief's 100 ms budget.
- An ongoing game keeps the service awake (documented by Render, verified over 30 min).
- 750 free hours per month cover one service running all month (a 31-day month is 744 hours).
- Switching providers means changing the deployment target, not the code.

Negative, with mitigations:

| Risk | Mitigation |
| --- | --- |
| First access after inactivity: 13.5 s measured, "about one minute" documented | "Connecting to server…" screen on the console; scheduled GitHub Actions warm-up workflow (pings `/health`) before the final defense. |
| Spin-down wipes in-memory rooms | Acceptable: idle rooms must be closed anyway. Client reconnection handles the case. |
| A second free service (preview, staging) shares the 750 hours | One always-on service only; previews spin down on their own. |
| Single instance, no horizontal scaling | Documented with the load test results; sufficient for the demo. |
| Free offering may change without notice | Northflank fallback, portable Docker image. |
| 4G latency not measured | Rerun `bench.js rtt` over a 4G hotspot and update this table. |

## Sources (official pages)

- [Render — Deploy for Free](https://render.com/docs/free)
- [Render changelog — free web services stay active while receiving WebSocket messages](https://render.com/changelog/free-web-services-now-remain-active-while-receiving-websocket-messages)
- [Northflank — Pricing](https://northflank.com/pricing)
- [Koyeb — Instances](https://www.koyeb.com/docs/reference/instances)
- [Koyeb — Scale-to-Zero](https://www.koyeb.com/docs/run-and-scale/scale-to-zero)
- [Cloudflare — Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/)
- [Cloudflare — Durable Objects WebSocket best practices](https://developers.cloudflare.com/durable-objects/best-practices/websockets/)
- [Oracle Cloud — Always Free Resources](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm)
- [GitHub Student Developer Pack — Heroku offer](https://education.github.com/pack)
- [Fly.io — Free Trial](https://fly.io/docs/about/free-trial/)
- [Railway — Pricing Plans](https://docs.railway.com/pricing/plans)
