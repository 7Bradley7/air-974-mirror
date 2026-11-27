# tooling-bench

Reproducible benchmark behind `docs/adr/ADR-008-tooling.md`: unit test runner, linter/formatter, end-to-end and load test tools for EpiAirConsole.

It is a throwaway sample, not project code. `src/room.ts` is a realistic room lifecycle module used as test and lint material.

## Contents

| Path | Role |
| --- | --- |
| `src/room.ts` | Room lifecycle sample (join, leave, disconnect, reconnect, host change, kick) |
| `templates/room.test.ts` | 24 tests, copied 30 times by `npm run generate` (720 tests) |
| `scripts/generate.mjs` | Builds the corpus: `tests/` and `lint-sample/` (200 files, ~30k lines) |
| `scripts/bench.sh` | Times every tool, 5 runs each, prints the median |
| `vitest.config.ts`, `jest.config.cjs` | Unit test runners compared |
| `biome.json`, `eslint.config.js`, `eslint.typed.config.js`, `.prettierrc.json` | Linters and formatters compared |
| `e2e/` | Tiny console/controller app + Playwright test: 1 console and 3 emulated phones in one test |
| `load/bots.mjs` | Load bots: N rooms × 8 phones, measures input → console → phone round trip |
| `probe/` | Floating/misused promise detection probe |
| `results-2026-11-02.txt` | Raw results used in the ADR |

## Run it

```bash
npm install
npx playwright install chromium   # first time only
npm run bench                     # ~3 min: generates the corpus and times every tool
```

Single pieces:

```bash
npm run generate && npm test      # Vitest on the 720 tests
npm run e2e                       # Playwright: console + iPhone 15 + Pixel 7 + Galaxy S9+
npm run e2e:server                # terminal 1: start the tiny relay on :4173
npm run load -- --rooms=50 --players=8 --rate=10 --seconds=20   # terminal 2
```

Timings depend on the machine: compare tools on the same machine, not absolute numbers across machines.
