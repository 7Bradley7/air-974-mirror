# ADR-008 — Testing, linting, end-to-end and load testing tools

- **Status**: Proposed
- **Date**: 2026-11-09 (measurements 2026-11-02)
- **Author**: Ju (CI/CD & backend)
- **Related issue**: Tooling benchmark (tests, lint, e2e, load tests)

## Context

The project brief sets these quality requirements:

| Requirement from the brief | Tool category |
| --- | --- |
| Unit or functional tests covering the room lifecycle (create, join, leave, reconnect, host change), the SDK, the logic of the three games, server-side action validation and text filtering | Unit test runner |
| End-to-end tests simulating a full game: one console and several controllers on emulated mobile browsers, runnable in one command | End-to-end framework |
| Linter and formatter applied automatically (pre-commit or CI) | Linter, formatter, git hooks |
| CI on every pull request: lint, tests, end-to-end tests, build; merge blocked if it fails | All of the above, fast enough for every PR |
| Load tests with simulated players (bots): rooms and players supported, latency under load, documented results | Load testing tool |
| A newcomer runs the tests within 15 minutes using only the README | Few tools, simple commands |

The stack is TypeScript on Node (see ADR-007 for the realtime server hosting). The tools must handle TypeScript and ES modules without extra build steps.

## Options considered

| Category | Candidates (version tested) |
| --- | --- |
| Unit tests | Vitest 5.0.5 · Jest 30.5.2 with `@swc/jest` |
| Lint and format | ESLint 10.14 + typescript-eslint 8.72 + Prettier 3.9 · Biome 2.6.4 · oxlint 1.90 |
| Type checking | `tsc` from TypeScript 5.9.3 · TypeScript 7.0.2 |
| End-to-end | Playwright 1.63 · Cypress 16 (documentation review, not installed) |
| Load testing | Custom Node bots (`ws`) · k6 · Artillery 2 (documentation review) |

## Measurements

Benchmark kit: `tools/tooling-bench/` (rerun with `npm run bench`). Raw output: `tools/tooling-bench/results-2026-11-02.txt`.

Setup: 2 vCPU Linux container, Node 22. Corpus: a realistic room lifecycle module, 30 test files (720 tests), 231 TypeScript files (~36,000 lines) for linting. Each figure is the median of 5 runs, wall clock, process start included. A GitHub-hosted runner has more CPU, so absolute times will be lower in CI; the comparison between tools is what matters.

### Unit tests (720 tests, 30 files)

| Runner | Full suite | One file |
| --- | --- | --- |
| Vitest, default (one isolated worker per file) | 4.6 s | 0.71 s |
| Vitest, `--no-isolate` | 1.1 s | — |
| Jest + `@swc/jest` | 1.9 s | 0.68 s |

No clear speed winner. Vitest's default per-file isolation costs about 100 ms per file on 2 CPUs; without isolation it is the fastest. A single file runs in the same time with both.

### Lint, format and type checking (231 files, ~36k lines)

| Tool | Time | Covers |
| --- | --- | --- |
| ESLint + typescript-eslint (recommended) | 3.9 s | Lint |
| ESLint + typescript-eslint (type-aware) | 9.9 s | Lint with type information |
| Prettier `--check` | 4.0 s | Format |
| **ESLint + Prettier (sum)** | **7.9 s** | Lint + format |
| **Biome `check`** | **0.65 s** | Lint + format |
| oxlint | 0.30 s | Lint only, no formatter |
| `tsc --noEmit`, TypeScript 5.9.3 | 3.6 s | Types |
| `tsc --noEmit`, TypeScript 7.0.2 | 0.54 s | Types |

Biome lints and formats in 0.65 s, about 12 times faster than ESLint plus Prettier. TypeScript 7 type-checks about 6.6 times faster than 5.9.

Promise safety probe (`probe/`, one floating promise and one misused promise, two common bugs in an async WebSocket server): Biome with its `noFloatingPromises` and `noMisusedPromises` rules and type-aware ESLint both report the 2 errors.

### End-to-end

Playwright ran a full scenario in one test: a desktop console page and three emulated phones (iPhone 15, Pixel 7, Galaxy S9+), each in its own browser context. The phones join with the room code, tap a button, the console shows the input and sends a vibration back. Median run time: **2.5 s**, local web server start included.

Cypress cannot drive this scenario: its documentation states that it "does not support controlling more than 1 open browser at a time". Testing a second client requires stubbing it or running it in a background process outside the browser.

### Load

The bots (`load/bots.mjs`) speak the same protocol as real clients: one bot console per room, 8 bot phones, each phone sending 10 inputs per second. The measured latency is the full path phone → server → console → server → phone.

| Rooms | Sockets | Round trips in 20 s | Median | p95 | p99 | Errors |
| --- | --- | --- | --- | --- | --- | --- |
| 10 | 90 | 15,841 | 0.6 ms | 3.8 ms | 8.1 ms | 0 |
| 50 | 450 | 79,533 | 0.9 ms | 3.5 ms | 13.2 ms | 0 |
| 100 | 900 | 158,573 | 1.2 ms | 6.7 ms | 23.4 ms | 0 |

These figures validate the tool, not the real server: the bots and a minimal relay shared the same 2 CPUs. Real capacity will be measured against the real server.

k6 and Artillery were not kept:

- k6 "isn't Node.js or a browser": npm packages with dependencies must be bundled first, and Node APIs are unavailable. The bots could not import our TypeScript SDK client directly.
- Artillery's WebSocket engine offers `connect`, `send`, `think`, `loop` and custom functions, with message counters and rates, but no built-in wait for a reply or per-message latency. Measuring our input → console → phone latency would need custom code anyway.

## Decision (proposed)

| Need | Choice | Command in CI |
| --- | --- | --- |
| Unit and integration tests | **Vitest** with V8 coverage | `vitest run --coverage` |
| Lint + format | **Biome** (`recommended` preset, a11y rules, `noFloatingPromises` and `noMisusedPromises` enabled for server code) | `biome ci` |
| Type checking | **`tsc --noEmit`**, TypeScript 7 (fall back to 6.0 if a tool in the stack is not compatible) | `tsc --noEmit` |
| Automatic formatting before commit | **husky + lint-staged** running `biome check --write` on staged files | — |
| End-to-end | **Playwright** (Chromium in CI, mobile device emulation, several browser contexts per test) | `playwright test` |
| Load tests | **Custom TypeScript bots** built on the SDK client, in `tools/load/` | Manual or scheduled workflow, not on every PR |

Why Vitest despite equal speed: TypeScript and ES modules work without a transformer or experimental flags, whereas Jest needs `@swc/jest` and its own documentation describes its ESM support as "experimental" (it requires Node's `--experimental-vm-modules` flag). The configuration format is the same as Vite, a likely front-end build tool. Per-file isolation stays on by default for safety; packages with pure logic (game rules, SDK) can use `--no-isolate` if CI time matters.

Why Biome over ESLint + Prettier: one tool and one config file instead of three packages, about 12 times faster (sub-second pre-commit hook), built-in accessibility rules for the WCAG goal, and the two promise rules that matter most for the server. It also leaves TypeScript free to move to version 7: typescript-eslint 8.72 only supports TypeScript up to 6.0 (`>=4.8.4 <6.1.0`).

Why Playwright: it is the only candidate that runs a console and several phones in one test, which is exactly what the brief asks.

Why custom bots: they reuse the real SDK client, so they test the real protocol and measure the latency players feel.

## Consequences

Positive:

- Five tools, plus the git hooks, cover every quality requirement: Vitest, Biome, `tsc`, Playwright and the bots.
- Fast feedback: lint and format under 1 s locally, type check under 1 s with TypeScript 7.
- The end-to-end test reproduces a real multi-phone game, which can also be demonstrated to the jury.
- The bots reuse project code, so a protocol change breaks the load test at compile time instead of silently.

Negative, with mitigations:

| Risk | Mitigation |
| --- | --- |
| Biome's two promise rules are in the `nursery` group: Biome documents that their behaviour "can change at any time", and they may miss complex cases | `tsc` strict mode, code review, and server tests on error paths. If they prove unreliable, add type-aware ESLint on `server/` only. |
| Biome has fewer framework plugins than ESLint | Check the chosen front-end framework's rules when the front-end ADR is written; add ESLint for that package only if a required rule is missing. |
| Mobile emulation is not a real iOS Safari or Android Chrome | Manual checks on real phones through the PR preview environment. |
| Playwright browsers add a download in CI | Cache `~/.cache/ms-playwright` in GitHub Actions. |
| Custom bots are code to maintain | Keep them small, typed and built on the SDK; their tests run in CI. |
| Vitest is slower than Jest with per-file isolation on small runners | Acceptable at our size; `--no-isolate` available for pure-logic packages. |

## Sources (official documentation)

- [Vitest — `isolate` option](https://vitest.dev/config/isolate)
- [Jest — ECMAScript Modules (experimental support)](https://jestjs.io/docs/ecmascript-modules)
- [Biome — `noFloatingPromises` rule (nursery)](https://biomejs.dev/linter/rules/no-floating-promises/)
- [typescript-eslint — Dependency versions (supported TypeScript range)](https://typescript-eslint.io/users/dependency-versions/)
- [Playwright — Isolation (browser contexts)](https://playwright.dev/docs/browser-contexts)
- [Playwright — Emulation](https://playwright.dev/docs/emulation)
- [Cypress — Trade-offs (one browser at a time)](https://docs.cypress.io/llm/markdown/app/references/trade-offs.md)
- [Grafana k6 — Modules ("k6 isn't Node.js")](https://grafana.com/docs/k6/next/using-k6/modules.md)
- [Grafana k6 — WebSockets](https://grafana.com/docs/k6/latest/using-k6/protocols/websockets/)
- [Artillery — WebSocket engine](https://www.artillery.io/docs/reference/engines/websocket)
