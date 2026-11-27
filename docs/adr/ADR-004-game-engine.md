# ADR-004 — Game Engine

**Status:** Proposed  **Date:** 2026-10-28  **Project:** AIR 974

## Context

AIR 974 is a browser-based game console. Games run on the console screen (computer or TV browser), and each player's smartphone is a controller built from platform components. The team must deliver **three original games** of different types (**real-time action, party, turn-based**) built only with the AIR 974 SDK.

The SDK is not a game engine: games must rely on an existing library for rendering, animation, physics and sound. The engine runs **only on the console screen**, not on the phones.

Constraints from the project brief: game isolation (a crashing game must not close the room), WCAG 2.2 AA for interfaces and Game Accessibility Guidelines for games, at least one game playable without sight, under 100 ms controller-to-screen latency, up to 8 players per room, a team of 3 developers and about three months.

## Problem / Decision to Make

Decide which engine the team uses for the three delivered games (Phaser, PixiJS or Three.js), and whether the SDK should depend on that engine.

## Decision

We will use **Phaser 4** as the default engine for the three games, and keep the **SDK engine-agnostic**.

Phaser provides rendering, input, physics, audio, tweens and scene management in a single package, which fits a small team with a fixed deadline and covers the most demanding game (real-time action) best.

## Alternatives Studied

| Option | Advantages | Disadvantages | Decision |
|---|---|---|---|
| **Phaser 4** (4.2.1) | Complete 2D game framework (scenes, input, Arcade and Matter physics, audio, tweens); best fit for real-time action; MIT | Largest bundle (362 KB gzip); recent major version, many tutorials still target v3; no accessibility helper found in the docs reviewed | **Selected** |
| **PixiJS 8** (8.22.0) | Light (150 KB gzip); fast renderer; built-in accessibility overlay for screen readers; frequent releases | Rendering only: physics and audio need extra libraries; more assembly work for the team | Rejected (accepted alternative for UI-heavy games) |
| **Three.js** (r186) | Smallest bundle (130 KB gzip); strong 3D and WebGPU support | 3D only, no game features; no semantic versioning; canvas content invisible to screen readers; none of the three game types needs 3D | Rejected (possible bonus 3D game) |

### Fit by game type (1–5, qualitative)

| Game type | Phaser | PixiJS | Three.js |
|---|---|---|---|
| Real-time action | **5** | 3 | 2 |
| Party | 4 | **4** | 2 |
| Turn-based | 4 | **4** | 2 |
| **Average** | **4.33** | **3.67** | **2.00** |

### Decision matrix

| Criterion | Weight | Phaser | PixiJS | Three.js |
|---|---|---|---|---|
| Fit with the 3 game types | 30 | 4.33 | 3.67 | 2.00 |
| Team productivity | 25 | 5 | 3 | 2 |
| Accessibility support | 15 | 2 | 4 | 2 |
| Performance and bundle size | 15 | 3 | 4 | 3 |
| Maintenance and stability | 15 | 4 | 5 | 4 |
| **Weighted score (/5)** | 100 | **3.90** | **3.80** | **2.45** |

The Phaser–PixiJS margin is small. PixiJS leads if accessibility or performance is weighted more heavily (3.87 vs 3.58 with 30% accessibility). Three.js ranks last under every weighting tested.

### Measured bundle size (minimal app, esbuild, minified)

| Engine | Raw | Gzip | Brotli |
|---|---|---|---|
| Phaser 4.2.1 | 1,362 KB | 362 KB | 290 KB |
| PixiJS 8.22.0 | 516 KB | 150 KB | 123 KB |
| Three.js r186 | 517 KB | 130 KB | 107 KB |

Phaser is imported without tree-shaking and includes physics and audio. A PixiJS game would add libraries for those. Runtime FPS and memory were **not** measured.

## Reasons

- **Team productivity:** one package covers most needs of the three games, so fewer integration decisions for a three-person team.
- **Fit with the hardest game:** real-time action needs a game loop, input, collisions, camera and sound together.
- **Bundle cost is low impact:** the engine loads once on the console screen, not on phones.
- **Accessibility does not depend on the engine alone:** controllers and platform screens are plain HTML, and the no-sight game relies on an audio and DOM-driven design.
- **Reversibility:** an engine-agnostic SDK and isolated games allow a game to use another engine without changing the platform.

## Consequences

**Positive**
- Faster delivery of the three games with fewer extra dependencies.
- One reference engine simplifies the game development guide and tutorial.
- Changing the engine for a single game stays cheap.

**Negative**
- Larger bundle than PixiJS and Three.js.
- Phaser 4 is a new major version: pin the version with a lockfile and use the v4 documentation, not v3 tutorials.
- Accessibility for in-game text and menus must be built with DOM elements or live regions.

## Sources

[Phaser 4.2.1](https://phaser.io/download/stable) · [Phaser 4.0.0 announcement](https://github.com/phaserjs/phaser/discussions/7274) · [PixiJS accessibility](https://pixijs.download/release/docs/accessibility.html) · [PixiJS v8.16.0](https://pixijs.com/blog/8.16.0) · [Three.js versioning](https://discoverthreejs.com/book/appendix/threejs-versions/) · [Three.js accessibility thread](https://discourse.threejs.org/t/accessibility-for-3d-websites/87092)
