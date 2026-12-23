# fork-ci Specification

## Purpose

TBD - created by archiving change add-fork-basic-ci. Update Purpose after archive.

## Requirements

### Requirement: The fork runs four basic checks on every change to jk

The repository SHALL have one fork-only workflow, `.github/workflows/fork-ci.yml`. It SHALL run only on pull requests into `jk` and on pushes to `jk`. It SHALL have exactly four jobs:

- `pnpm check`: `pnpm check` on Ubuntu with Node 22.
- `lifecycle tests`: the plugin tests in `plugins/lifecycle` on Ubuntu with Node 24.
- `openspec validate`: `openspec validate --all` on Ubuntu, with the OpenSpec version the app bundles.
- `ios lint`: `node apps/ios/scripts/ios.mjs lint` on `ubuntu-24.04`.

#### Scenario: The workflow has the triggers, the jobs and the pinned OpenSpec version

- **WHEN** the test reads `.github/workflows/fork-ci.yml` and `apps/desktop/bundled-tools/package.json`
- **THEN** the triggers are exactly `pull_request` and `push`, both limited to the branch `jk`; the workflow has exactly the four jobs above, each with its runner and command; and the OpenSpec version in the command equals the bundled version
- **Verified by:** `node plugins/lifecycle/bin/check.mjs scripts/fork-ci.test.mjs "the fork CI workflow runs four checks on pull requests into jk and pushes to jk"`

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

### Requirement: The fork's pull requests show the four checks

A pull request into `jk` SHALL show the four jobs of the fork CI workflow as checks on its latest commit.

#### Scenario: This branch's pull request passed the four checks

- **GIVEN** this branch is pushed and has an open pull request into `jk`
- **WHEN** the test reads the pull request with `gh pr view --json headRefOid,statusCheckRollup`
- **THEN** the head commit equals the local `HEAD`, and the checks `pnpm check`, `lifecycle tests`, `openspec validate` and `ios lint` each have the conclusion `SUCCESS`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs scripts/fork-ci.test.mjs "this branch's pull request passed the four fork CI checks"`

### Requirement: The inherited upstream workflows do not run on the fork

The six workflows inherited from upstream SHALL be disabled on `jkirsteins/pi-gui` with GitHub's per-workflow disable: `ci.yml`, `claude-code-review.yml`, `claude.yml`, `desktop-core-trend.yml`, `release.yml` and `windows-release-diagnostic.yml`. Their files SHALL stay unchanged. The fork CI workflow SHALL stay active.

#### Scenario: The upstream workflows are disabled and the fork CI workflow is active

- **WHEN** the test lists the workflows with `gh api repos/jkirsteins/pi-gui/actions/workflows`
- **THEN** each of the six upstream workflow paths has the state `disabled_manually`, and `.github/workflows/fork-ci.yml` has the state `active`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs scripts/fork-ci.test.mjs "the inherited upstream workflows are disabled on the fork"`

### Requirement: jk accepts merges only with green checks on an up-to-date branch

`jkirsteins/pi-gui` SHALL have one active branch ruleset named `jk required checks` that targets only `refs/heads/jk`. It SHALL require the status checks `pnpm check`, `lifecycle tests`, `openspec validate` and `ios lint`, each from GitHub Actions (integration id 15368), with the strict policy that the branch is up to date with `jk`. Its only bypass actor SHALL be the repository role Admin (actor id 5) with bypass mode `always`, so that the admin can push to `jk` directly.

#### Scenario: The ruleset on jk has the four checks, the strict policy and the admin bypass

- **WHEN** the test reads the ruleset named `jk required checks` with `gh api repos/jkirsteins/pi-gui/rulesets/<id>`
- **THEN** its enforcement is `active`, it includes only `refs/heads/jk`, its `required_status_checks` rule has `strict_required_status_checks_policy: true` and exactly the four check names with integration id 15368, and its only bypass actor is `RepositoryRole` 5 with bypass mode `always`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs scripts/fork-ci.test.mjs "jk requires the four fork CI checks on an up-to-date branch"`
