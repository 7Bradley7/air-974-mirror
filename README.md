# AIR 974

A browser-based game console where players' smartphones are the controllers.

The console runs full screen in the browser of a computer or a TV. Each player joins with a phone, which becomes their controller. No hardware to buy: one screen and a few phones are enough.

> **Status:** early development (project kickoff, Oct 2026). Nothing is playable yet.

## What it is

AIR 974 is a **platform**, not a single game:

- **Console**: rooms with a short code and a QR code, lobby, game catalog, scores and rematch.
- **Real-time server**: connects the console and up to 8 controllers per room, with several rooms in parallel, reconnection and host change.
- **Dynamic controllers**: each game describes the controller it needs (buttons, d-pad, joystick, touch zone, text input, choices, drawing, phone sensors).
- **SDK**: lets any developer build a game for the console without touching the platform code.
- **Three original games** built only with the SDK, to prove that it works.
- **Accessible by design**: WCAG 2.2 AA for the interfaces and accessibility options available to every game.

## Tech stack

To be decided after the benchmark (decision meeting planned for November 3). Each choice will be recorded as an architecture decision record (ADR) in `docs/`.

## Getting started

The one-command setup will be documented here once the stack is chosen and the first code lands. The goal: clone the repository, read this file only, and be able to run the console, join a room with the controller simulator and run the tests in under 15 minutes.

## Planned repository layout

```
apps/console      screen application
apps/controller   phone controller
apps/server       real-time server
packages/sdk      game development kit
games/            the three games
docs/             user guide, technical docs, game developer guide, ADRs
```

## Documentation

- [Contributing guide](CONTRIBUTING.md)
- [Code of Conduct](CODE_OF_CONDUCT.md)
- [Changelog](CHANGELOG.md)
- Technical documentation, user guide and game developer guide: coming in `docs/`.

## Team

- Bradley: front end (console and controller), accessibility, brand identity
- Julien: back end (real-time server), CI/CD
- Nathan: full stack (SDK, accounts and profiles)

## AI usage declaration

AI tools are allowed on this project and must be declared here. Everything produced with them is reviewed, tested and owned by the team, like any other contribution.

| Tool | Used for |
| --- | --- |
| Claude (Anthropic) | Project planning, Notion and GitHub setup, repository documentation drafts |

## License

Released under the [MIT License](LICENSE).
