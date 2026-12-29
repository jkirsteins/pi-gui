# fork-ci Specification

## Purpose

TBD - created by archiving change add-fork-basic-ci. Update Purpose after archive.

## Requirements

### Requirement: The fork runs its basic checks on every change to jk

The fork-only workflow `.github/workflows/fork-ci.yml` SHALL run only on pull requests into `jk` and pushes to `jk`, with exactly five jobs:

- `pnpm check`: `pnpm check`, Ubuntu, Node 22.
- `lifecycle tests`: the tests in `plugins/lifecycle`, Ubuntu, Node 24.
- `openspec validate`: `openspec validate --all`, Ubuntu, the bundled OpenSpec version.
- `ios lint`: `node apps/ios/scripts/ios.mjs lint`, `ubuntu-24.04`.
- `rust check`: `pnpm check:rust`, Ubuntu, Node 22.

#### Scenario: The workflow has the triggers, the jobs and the pinned OpenSpec version

- **WHEN** the test reads `.github/workflows/fork-ci.yml` and `apps/desktop/bundled-tools/package.json`
- **THEN** the triggers are exactly `pull_request` and `push`, both limited to the branch `jk`; the workflow has exactly the five jobs above, each with its runner and command; and the OpenSpec version in the command equals the bundled version
- **Verified by:** `node plugins/lifecycle/bin/check.mjs scripts/fork-ci.test.mjs "the fork CI workflow runs its checks on pull requests into jk and pushes to jk"`

#### Scenario: Broken Rust fails the command of the Rust job

- **WHEN** the test runs `pnpm check:rust` in the repository, and then its script in three small crates: one badly formatted, one with a clippy finding and one with a failing test
- **THEN** the command exits 0 in the repository and non-zero in each of the three crates
- **Verified by:** `node plugins/lifecycle/bin/check.mjs scripts/check-rust.test.mjs "check:rust passes on the repository workspace and fails on a format, clippy or test failure"`

### Requirement: A broken input fails the matching check

The command of the `openspec validate` job SHALL exit non-zero when a change is invalid. The command of the `ios lint` job SHALL exit non-zero when a Swift file is badly formatted.

#### Scenario: A change without a scenario fails the OpenSpec check

- **GIVEN** a temporary OpenSpec project with one change whose requirement has no scenario
- **WHEN** the test runs the `run` command of the `openspec validate` job, read from the workflow, in that project
- **THEN** the command exits non-zero, and the same command exits 0 after the requirement gets a scenario
- **Verified by:** `node plugins/lifecycle/bin/check.mjs scripts/fork-ci.test.mjs "the openspec validate job's command fails on a change without a scenario"`

#### Scenario: Badly formatted Swift fails the iOS check

- **GIVEN** a temporary app folder with the repository's `.swiftlint.yml` and `.swift-format`, and a file `Pi/Bad.swift` that contains `struct   Bad{let value:Int=1}`
- **WHEN** the test runs `node apps/ios/scripts/ios.mjs lint <that folder>`
- **THEN** the command exits non-zero, and the same command exits 0 after `Pi/Bad.swift` is replaced with the same struct, correctly formatted with 4-space indentation
- **Verified by:** `node plugins/lifecycle/bin/check.mjs scripts/fork-ci.test.mjs "the ios lint job's command fails on badly formatted Swift"`

### Requirement: The inherited upstream workflows do not run on the fork

The six workflows inherited from upstream SHALL be disabled on `jkirsteins/pi-gui` with GitHub's per-workflow disable: `ci.yml`, `claude-code-review.yml`, `claude.yml`, `desktop-core-trend.yml`, `release.yml` and `windows-release-diagnostic.yml`. Their files SHALL stay unchanged. The fork CI workflow SHALL stay active.

#### Scenario: The upstream workflows are disabled and the fork CI workflow is active

- **WHEN** the test lists the workflows with `gh api repos/jkirsteins/pi-gui/actions/workflows`
- **THEN** each of the six upstream workflow paths has the state `disabled_manually`, and `.github/workflows/fork-ci.yml` has the state `active`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs scripts/fork-ci.test.mjs "the inherited upstream workflows are disabled on the fork"`

### Requirement: The fork's pull requests show the fork CI checks

A pull request into `jk` SHALL show the five jobs of the fork CI workflow as checks on its latest commit.

#### Scenario: This branch's pull request passed the fork CI checks

- **GIVEN** this branch is pushed and has an open pull request into `jk`
- **WHEN** the test reads the pull request with `gh pr view --json headRefOid,statusCheckRollup`
- **THEN** the head commit equals the local `HEAD`, and the checks `pnpm check`, `lifecycle tests`, `openspec validate`, `ios lint` and `rust check` each have the conclusion `SUCCESS`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs scripts/fork-ci.test.mjs "this branch's pull request passed the fork CI checks"`

### Requirement: jk accepts merges only when every fork CI job is green on an up-to-date branch

`jkirsteins/pi-gui` SHALL have one active branch ruleset named `jk required checks` that targets only `refs/heads/jk`. It SHALL require every job of the fork CI workflow on `jk` as a status check, each from GitHub Actions (integration id 15368), with the strict policy that the branch is up to date with `jk`. Its only bypass actor SHALL be the repository role Admin (actor id 5) with bypass mode `always`, so that the admin can push to `jk` directly.

#### Scenario: The ruleset requires every job of the workflow on jk

- **WHEN** the test reads `.github/workflows/fork-ci.yml` from the branch `jk` on GitHub, and the ruleset named `jk required checks` with `gh api repos/jkirsteins/pi-gui/rulesets/<id>`
- **THEN** its enforcement is `active`, it includes only `refs/heads/jk`, its `required_status_checks` rule has `strict_required_status_checks_policy: true` and exactly the job names of that workflow with integration id 15368, and its only bypass actor is `RepositoryRole` 5 with bypass mode `always`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs scripts/fork-ci.test.mjs "jk requires every job of its fork CI workflow on an up-to-date branch"`
