# fork-ci Specification

## MODIFIED Requirements

### Requirement: The fork runs its basic checks on every change to jk

`.github/workflows/fork-ci.yml` SHALL run only on every pull request into `jk` and on pushes to `jk` that change a file outside `backlog/`, with exactly five jobs:

- `pnpm check`: `pnpm check`, Ubuntu, Node 22.
- `lifecycle tests`: tests in `plugins/lifecycle`, Ubuntu, Node 24.
- `openspec validate`: `openspec validate --all`, Ubuntu, the bundled OpenSpec version.
- `ios lint`: `node apps/ios/scripts/ios.mjs lint`, `ubuntu-24.04`.
- `rust check`: `pnpm check:rust`, Ubuntu, Node 22.

#### Scenario: The workflow has the triggers, the jobs and the pinned OpenSpec version

- **WHEN** the test reads `.github/workflows/fork-ci.yml` and `apps/desktop/bundled-tools/package.json`
- **THEN** the triggers are exactly `pull_request` and `push`, both limited to the branch `jk`; `push` ignores exactly the paths `backlog/**` and `pull_request` has no path filter; the workflow has exactly the five jobs above, each with its runner and command; and the OpenSpec version in the command equals the bundled version

#### Scenario: Broken Rust fails the command of the Rust job

- **WHEN** the test runs `pnpm check:rust` in the repository, and then its script in three small crates: one badly formatted, one with a clippy finding and one with a failing test
- **THEN** the command exits 0 in the repository and non-zero in each of the three crates
