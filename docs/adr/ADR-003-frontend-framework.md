# ADR-003: Frontend framework for the console and the controller

- **Status:** Proposed
- **Date:** 2026-11-01
- **Project:** AIR 974 (EpiAirConsole)

## Context

AIR 974 needs two web frontends: the **console** (shared screen, large display) and the **controller** (player's phone, loaded by scanning a QR code, on mobile networks). Both talk to the backend in real time (WebSocket) through our SDK. The frontend must be accessible (WCAG 2.2 AA), light on the controller side, and buildable by a small team in a few sprints.

## Problem

Which framework should we use for the console and the controller UI: React, Vue or Svelte?

## Decision

**React 19 + Vite + TypeScript**, shared by the console and the controller (one monorepo package for common UI, one app per screen). To be confirmed at the decision meeting of 3 November 2026.

## Alternatives Studied

| Option | Version tested (1 Nov 2026) | Summary |
|---|---|---|
| React + Vite | react 19.3.1, vite 8.3.5 | Largest ecosystem, best accessible headless libraries, heaviest runtime |
| Vue 3 + Vite | vue 3.5.44 (3.6 Vapor still pre-release) | Good balance, lighter runtime, smaller accessible-library choice |
| Svelte / SvelteKit | svelte 5.57.3, @sveltejs/kit 3.1.1 | Lightest output, smaller ecosystem, fewer accessible components |

### Ruled out without measurement

| Option | Reason |
|---|---|
| Next.js | A meta-framework on top of React, not an alternative to it. Its main benefits (SSR, SEO, file routing, API routes) are not needed: the console and the controller are browser apps talking to a separate backend over WebSocket. It would add a Node server to deploy and overlap with our backend. React + Vite gives the same UI layer, simpler and lighter. The same reasoning applies to Nuxt (Vue) and SvelteKit (Svelte). |
| Preact | Same API as React (~4 kB). Kept as a fallback if the controller weight becomes a problem. |
| Solid | Very fast, but small ecosystem and few ready-made accessible components. |
| Angular | Heavy and slow to learn for a short project. |
| Qwik | Designed around SSR and resumability, which we do not need. |

Accessible headless libraries available: React Aria Components 1.22.1 (React), Reka UI 2.11.0 (Vue), Bits UI 2.20.3 (Svelte).

## Measured bundle size

Minimal app (one counter button) built with `vite build`, JS only, minified. Brotli measured with Node `zlib` at quality 11.

| Framework | Raw | Gzip | Brotli |
|---|---|---|---|
| React 19.3.1 | 219.6 kB | 67.7 kB | 58.3 kB |
| Vue 3.5.44 | 62.0 kB | 24.0 kB | 21.9 kB |
| Svelte 5.57.3 | 25.3 kB | 10.1 kB | 9.1 kB |

These are baselines, not real app sizes: the framework runtime weighs less and less as the app grows, and ~58 kB brotli stays acceptable on a modern phone for a controller loaded once per game.

## Decision matrix

Scores from 1 to 5. Weighted score = sum(weight x score) / 100.

| Criterion | Weight | React | Vue | Svelte |
|---|---|---|---|---|
| Team experience | 25 | 5 | 3 | 2 |
| Accessibility ecosystem (WCAG 2.2 AA) | 20 | 5 | 4 | 3 |
| Weight / performance on the controller | 15 | 3 | 4 | 5 |
| Ecosystem and libraries | 15 | 5 | 4 | 3 |
| TypeScript and real-time SDK integration | 10 | 5 | 4 | 4 |
| Risk / learning curve | 10 | 4 | 4 | 3 |
| Longevity | 5 | 5 | 4 | 3 |
| **Weighted total** | 100 | **4.60** | **3.75** | **3.15** |

The scores are the author's judgment and must be challenged by the team; the totals were computed by script.

## Reasons

- The team already knows React and TypeScript, so no ramp-up time in a short project.
- React Aria Components gives accessible, tested building blocks (keyboard, focus, screen readers), which matters for WCAG 2.2 AA. Svelte's compiler only warns about a limited set of a11y issues.
- The extra ~36 kB brotli compared to Vue is the price paid; it is acceptable for the controller.

## Consequences

- Positive: fast start, large ecosystem, shared UI code between console and controller.
- Negative: heaviest baseline; we must watch the controller bundle (code splitting, budget check in CI).
- If the controller weight becomes a problem, Preact is a possible fallback with the same React API (not benchmarked here).

## Sources

- npm registry versions, checked 1 Nov 2026 (`npm view`)
- Bundle measurements: minimal apps built with Vite 8.3.5 (see table above)
- WCAG 2.2: https://www.w3.org/TR/WCAG22/
- React Aria Components: https://react-spectrum.adobe.com/react-aria/
- Reka UI: https://reka-ui.com/
- Bits UI: https://bits-ui.com/
- Svelte accessibility warnings: https://svelte.dev/docs/svelte/compiler-warnings
