# ADR-005 — Database and Room State Storage

**Status:** Proposed  
**Date:** 2026-10-30  
**Project:** AIR 974

## Context

AIR 974 is a browser-based game console. The console screen runs in a computer or TV browser; each player’s smartphone acts as a dynamic controller. The platform must support:
 
- Optional user accounts (profiles, history, statistics, favourite games, per-game rankings and achievements).
- Persistent scores and leaderboards.
- Temporary room state: short-lived rooms (up to 8 players), host transfer, reconnection after sleep/network loss, automatic cleanup of inactive rooms, and multiple concurrent rooms on the same server.
- Server authority over actions (anti-cheat).
- Low end-to-end latency (target < 100 ms) between a controller input and the screen update.
- Low operational complexity for a small team and free-tier hosting for continuous deployment.
The real-time transport (WebSocket / equivalent) already handles live controller input and screen updates. Storage is required for durable player data and for the coordination state of rooms that must survive beyond a single connection.

## Problem / Decision to Make

Choose a single **database technology** for both:
 
1. Persistent data — accounts, scores, leaderboards, achievements.
2. Coordination state of rooms that must outlive a connection or a server restart — room code, host, player slots, reconnection tokens, inactivity deadlines.
Options under consideration: PostgreSQL, SQLite/libSQL, MongoDB, Redis.

## Decision

We will use **PostgreSQL** as the sole database of the platform. Room state is split in two tiers:
 
1. **Hot state — in the memory of the real-time server (not a datastore).** Live connections, the current game state, controller inputs, per-room timers (inactivity, reconnection grace period). The real-time server is the sole writer and the authority over this state. **Game actions and controller inputs never go through the database**: with up to 8 players per room and a latency target below 100 ms, no database round-trip sits on the hot path.
2. **Durable state — PostgreSQL.**
   - Accounts, profiles, scores, leaderboards, achievements (written at the end of a game or on account events, never per input).
   - Optionally, a lightweight **room snapshot** (room code, host id, player slots, hashed reconnection tokens, `last_activity_at`, `expires_at`), written only on low-frequency events: room creation, join/leave, host transfer, game start/end. It lets the server restore rooms in lobby state and accept reconnections after a restart or redeploy, and lets a periodic job delete expired rooms.
If the real-time process restarts, the in-progress game state is lost; rooms can be restored from their snapshot, and players reconnect to the lobby. This is acceptable for short party games.
 
No second database technology is introduced: the in-memory hot state is ordinary process memory of the real-time server, not a separate system to operate.
 
PostgreSQL provides ACID transactions, relational integrity, mature indexing, JSONB flexibility for profiles and snapshot payloads, and managed offerings with a free plan.

## Alternatives Studied

| Option | Advantages | Disadvantages | Decision |
|---|---|---|---|
| **PostgreSQL** | Strong ACID, excellent for accounts & transactional scores, rich indexing & JSONB, free-tier managed offerings (Neon, Supabase), mature tooling, can hold both durable and temporary data |  Not meant for per-input room updates (hence the in-memory hot state); requires connection pooling and a cleanup job for expired room snapshots | **Selected** |
| **SQLite / libSQL** | Zero-config, embedded, tiny operational footprint, libSQL adds remote HTTP + replicas | Only one writer at a time (even in WAL mode), which limits concurrent writes under multi-process load; weaker horizontal scaling | Rejected |
| **MongoDB** | Flexible document model for player profiles and room documents, easy horizontal scaling | Multi-document ACID transactions exist (since 4.0) but are documented with performance caveats and limits (e.g. 60 s default abort); the relational model (accounts ↔ scores ↔ achievements, leaderboards) is a better fit than documents | Rejected |
| **Redis** | Sub-ms latency, native TTLs, sorted sets ideal for leaderboards & presence | Durability depends on configuration (RDB snapshots can lose recent writes; AOF trades latency for safety); memory-bound; unsuitable alone for accounts and long-term scores; would be a second technology while the hot state already lives in the real-time server | Rejected |

### Fit by data type (1–5, qualitative)

| Data type | PostgreSQL | SQLite/libSQL | MongoDB | Redis |
|---|---|---|---|---|
| Accounts & profiles | **5** | 3 | 4 | 1 |
| Scores / leaderboards (persistent) | **5** | 3 | 3 | 2 |
| Temporary room state | **4** | 2 | 3 | 5 |
| Concurrent multi-room load | **4** | 2 | 4 | 5 |
| **Average** | **4.50** | **2.50** | **3.50** | **3.25** |

### Decision matrix

| Criterion | Weight | PostgreSQL | SQLite/libSQL | MongoDB | Redis |
|---|---|---|---|---|---|
| Fit with accounts + scores | 30 | 5 | 3 | 4 | 2 |
| Fit with temporary room state | 25 | 4 | 2 | 3 | 5 |
| Team productivity / ops simplicity | 20 | 4 | 5 | 3 | 3 |
| Free-tier / deployment ease | 15 | 4 | 5 | 3 | 4 |
| Consistency & anti-cheat support | 10 | 5 | 3 | 3 | 2 |
| **Weighted score (/5)** | 100 | **4.40** | **3.45** | **3.30** | **3.25** |

PostgreSQL ranks first under every realistic weighting that values durability and consistency. Redis leads only if temporary state is weighted extremely heavily and durability is ignored. SQLite/libSQL and MongoDB trail on concurrency or transactional guarantees.

## Reasons

- **Single database technology** — One system to operate, monitor, back up and deploy. The hot room state stays in the real-time server’s memory, so no second datastore is needed.
- **Latency** — Keeping the hot path out of the database is what makes the < 100 ms target realistic with 8 players per room; PostgreSQL is only hit for durable or low-frequency events.
- **Consistency & authority** — ACID transactions guarantee atomic score updates, achievement unlocks and account changes. The real-time server remains the sole writer of room state.
- **Modelling flexibility** — JSONB columns hold flexible player profiles and snapshot payloads and can be indexed (GIN); relational tables + indexes handle leaderboards and queries.
- **Team velocity & hosting** — Excellent TypeScript/Node clients, abundant documentation, and managed PostgreSQL with a free plan (see “Free-plan constraints” below).
- **Reversibility** — A thin repository abstraction keeps the rest of the platform independent of the concrete store. Local development and tests use PostgreSQL as well (for example a local container), so that dev, test and production share the same engine and SQL dialect.

## Consequences

**Positive**
- One database, one connection string, one migration path, one backup strategy.
- Strong guarantees for accounts, scores and anti-cheat logic.
- Game actions never wait on the database; the latency budget is spent on the network and the game loop.
- Reconnection after a server restart and host transfer rely on a small snapshot table updated by ordinary SQL.
- The expected volume (rooms of ≤ 8 players, durable writes only at game end or on account events) is small enough for a free managed plan.
**Negative**
- Hot room state is lost if the real-time process crashes or is redeployed; only the lobby-level snapshot survives.
- With in-memory room state, each room must be owned by a single real-time instance. Scaling to several instances requires routing players of a room to the same instance, or a new ADR (for example a shared in-memory store such as Redis).
- A background cleanup job (or query-time filtering on `expires_at`) is required for expired room snapshots.
- The team must design the schema carefully so snapshot data does not bloat the durable tables, and watch the free-plan quotas (storage, compute hours, inactivity pause).

## Sources
 
- PostgreSQL documentation, JSON types (JSON/JSONB, GIN indexing): https://www.postgresql.org/docs/current/datatype-json.html
- Neon, plans and Free-plan allowances: https://neon.com/docs/introduction/plans and https://neon.com/faqs/free-plan-limits-and-quotas
- Supabase, pricing and Free-plan limits (500 MB, 2 active projects, pause after one week of inactivity): https://supabase.com/pricing
- Railway, plans and free trial: https://docs.railway.com/pricing/plans and https://docs.railway.com/pricing/free-trial
- SQLite, Write-Ahead Logging (readers and a writer can run concurrently, but only one writer at a time): https://www.sqlite.org/wal.html
- Redis, persistence (RDB snapshots and AOF, with their durability trade-offs): https://redis.io/docs/management/persistence/
- MongoDB, performance best practices for transactions (multi-document ACID transactions, 60 s default limit, cache pressure): https://www.mongodb.com/resources/products/capabilities/performance-best-practices-transactions-and-read-write-concerns