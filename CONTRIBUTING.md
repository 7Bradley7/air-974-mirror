# Contributing to AIR 974

Thanks for helping! This guide explains how we work so that every contribution is easy to review and merge. Everything in this repository (code, comments, commits, issues, documentation) is written in English.

## Before you start

1. Read the [README](README.md) and the [Code of Conduct](CODE_OF_CONDUCT.md).
2. Pick an issue from the [project board](https://github.com/users/7Bradley7/projects/1). Issues labelled `good first issue` are a good place to begin.
3. Comment on the issue or assign it to yourself so nobody else starts the same work.

## Branches

We use two permanent branches:

- `main`: stable and deployed. It only receives merges from `dev` when we cut a release, and from `hotfix/` branches.
- `dev`: integration branch. Every working branch starts from it and goes back into it through a pull request.

Our branch naming follows [Naming conventions for Git Branches](https://medium.com/@abhay.pixolo/naming-conventions-for-git-branches-a-cheatsheet-8549feca2534), using the GitHub issue number where the article uses a ticket number.

Naming rules:

- Lowercase only, words separated by hyphens.
- Letters, digits and hyphens only: no spaces, underscores or punctuation.
- No consecutive hyphens and no trailing hyphen.
- Short and descriptive.

| Prefix | Use | Example |
| --- | --- | --- |
| `feature/` | New feature | `feature/21-room-codes` |
| `bugfix/` | Bug fix | `bugfix/34-reconnection-loop` |
| `hotfix/` | Urgent fix, started from `main` and merged into `main` and `dev` | `hotfix/40-room-code-leak` |
| `release/` | Release preparation, started from `dev`, merged into `main` and tagged | `release/v1.0.0` |
| `docs/` | Documentation | `docs/11-readme` |

For tests, CI or refactoring, use `feature/` or `bugfix/` depending on the effect. One branch per issue, and keep branches short-lived.

Never push directly to `main` or `dev` once branch protection is enabled: use a pull request.

## Commits

Our commit messages follow the [Conventional Commits Cheatsheet](https://gist.github.com/qoomon/5dfcdf8eec66a051ecd85625518cfd13) (which complies with the [Conventional Commits](https://www.conventionalcommits.org/) specification).

```
type(scope): description

optional body

optional footer
```

- **type** is one of: `feat`, `fix`, `refactor`, `perf`, `style`, `test`, `docs`, `build`, `ops`, `chore`.
- **scope** is optional and names a logical part of the project (`server`, `console`, `controller`, `sdk`, `games`, `docs`, `ci`). Never put an issue number in the scope.
- **description** is mandatory: imperative present tense ("add", not "added"), no capital letter at the start, no final period.
- **body** (optional) explains why the change is made and how it differs from the previous behaviour.
- **footer** (optional) holds issue references (`Closes #12`, `Refs #12`) and breaking changes.
- A breaking change adds `!` before the colon and a footer starting with `BREAKING CHANGE:`.
- First commit of a repository: `chore: init`. Merge and revert commits keep Git's default message.

| Type | Use it for |
| --- | --- |
| `feat` | Adding, changing or removing a feature of the API or the UI |
| `fix` | Fixing a bug of the API or the UI |
| `refactor` | Restructuring code without changing behaviour |
| `perf` | A refactor that specifically improves performance |
| `style` | Formatting only (white space, semicolons) |
| `test` | Adding or correcting tests |
| `docs` | Documentation only |
| `build` | Build tools, dependencies, project version |
| `ops` | Infrastructure, deployment scripts, CI/CD pipelines, backups |
| `chore` | Other maintenance tasks (for example editing `.gitignore`) |

Examples:

```
feat(server): add short room codes
fix(controller): keep the screen awake while playing
docs: explain how to add a controller component
ops(ci): run unit tests on every pull request
feat(sdk)!: remove the legacy player event
```

Versions follow semantic versioning: a breaking change bumps the major version, a `feat` bumps the minor version, and everything else (including `fix`) bumps the patch version.

## Pull requests

1. Open the pull request against `dev` (releases go from `dev` to `main`).
2. Give it a title in the commit format, write the description in English, fill in the pull request template and link the issue it closes (`Closes #n`).
3. At least one teammate must review it. Reply to every comment before merging.
4. The CI must be green (build, lint, tests, code quality) once those checks exist.
5. The author of the pull request merges it as soon as it is approved: reviewers approve, they do not merge.
6. Prefer "Squash and merge" so the history stays readable.

## Definition of done

- The code builds and the tests pass.
- New behaviour is covered by tests (unit, and end-to-end for user flows).
- Linter, formatter and code quality checks are clean.
- Documentation is updated when behaviour or setup changes.
- Accessibility is checked for any interface change (see below).
- No secrets, no dead code, no unused files.

## Accessibility

Interfaces target WCAG 2.2 level AA. In practice: keyboard navigation on the console, semantic HTML, contrast of at least 4.5:1, never information by colour alone, touch targets of at least 44 x 44 px on the controller, and a touch alternative for every sensor-based control.

## Security

- Never commit secrets. Use environment variables and copy `.env.example` to `.env`.
- The server is authoritative: never trust data coming from a client.
- Report a vulnerability privately to a maintainer rather than in a public issue.

## Use of AI tools

AI tools are allowed but must be declared in the README. You stay responsible for everything you submit: be able to explain every line, and apply the same standards (tests, review, licences) as for any other code.

## Questions

Ask on the team Discord, or open an issue.
