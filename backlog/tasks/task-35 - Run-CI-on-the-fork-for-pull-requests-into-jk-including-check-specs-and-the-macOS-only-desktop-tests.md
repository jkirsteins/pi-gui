---
id: TASK-35
title: >-
  Run CI on the fork for pull requests into jk, including check-specs and the
  macOS-only desktop tests
status: To Do
assignee: []
created_date: '2026-12-05T18:06:00Z'
updated_date: '2026-12-27T08:25:23Z'
labels:
  - fork
  - gates
milestone: m-1
dependencies:
  - TASK-9
references:
  - >-
    /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Pi agent setup -
    design.md
  - .github/workflows/ci.yml
priority: medium
type: chore
ordinal: 35000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why this exists: the lifecycle leans on CI. The always-push rule opens a draft PR at the first push "so CI runs on every later push". The PR -> Done gate requires CI to be green. The PR Babysitter's third step is to fix failing checks. All PRs from the lifecycle go into `jk` on the fork (`jkirsteins/pi-gui`), never upstream. If no workflow runs for those PRs, the gate has nothing to check and the Babysitter has nothing to watch.

What is known (from the workflow files in this checkout, `.github/workflows/`):
- `ci.yml` runs on push to `main` and on every `pull_request`, with no base-branch filter. A PR into `jk` would start it, provided GitHub Actions is enabled on the fork. Its required job is named "CI required".
- Direct commits on `jk` (for example Backlog.md's auto-commits) do not match the push trigger, which is `main` only.
- `claude-code-review.yml` runs on PRs that are opened, marked ready or reopened, skips drafts, and needs a secret token the fork does not have by default.
- `claude.yml` reacts to comments from the repo owner that mention the Claude bot.
- `release.yml` runs on version tags; `desktop-core-trend.yml` runs on a daily schedule; `windows-release-diagnostic.yml` runs on push to `main` for its own path.
- The design does not cover fork CI at all. Nothing here is decided.

Open questions:
- Is GitHub Actions enabled on the fork? Forks usually start with workflows disabled.
- Which upstream workflows should run on the fork? The scheduled, release and Claude review ones are upstream's and need secrets or make no sense here, but changing workflow files is a fork patch that can conflict on every upstream sync. Disabling single workflows in the repository settings avoids a patch.
- Cost: the CI uses hosted runners; whether the fork's Actions minutes cover it is not checked.
- Should pushes to `jk` itself run CI, so that a merge into `jk` is checked too?
- What should the PR -> Done gate do for a PR that has no checks at all?
- Should the lifecycle plugin's own tests (`node --test` in `plugins/lifecycle`) be added to CI? They are not part of upstream's `pnpm check`.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 gh api repos/jkirsteins/pi-gui/actions/permissions --jq .enabled prints true
- [ ] #2 Opening a PR into jk starts the CI workflow: gh pr checks <n> lists the check 'CI required'
- [ ] #3 gh pr checks <n> reports all checks passing on a PR that changes nothing of substance
- [ ] #4 A push to an open PR's branch starts a new CI run, shown by gh run list --branch <branch>
- [ ] #5 gh run list --repo jkirsteins/pi-gui shows no failing run of the release, trend or Claude workflows caused by missing secrets
- [ ] #6 The PR to Done gate's behaviour for a PR with no checks is decided and covered by a gate test
- [ ] #7 Pull requests into jk run the Linux desktop Core e2e shards (or an agreed subset), shown by gh pr checks <n>
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-05: Actions are enabled on the fork and ci.yml triggers on pull_request, but no check ran on PR 1. Forks need their workflows switched on once in the repository's Actions tab.

Merged into this task in the 2026-12-13 backlog trim (the merged tasks are archived; their full text follows so nothing is lost):

### TASK-38: CI runs the check-specs command on every pull request
`plugins/lifecycle/bin/check-specs.mjs` (OpenSpec change add-check-specs-command, PR #1) runs every "Verified by" check under openspec/specs and exits 1 when any fails. It exists so CI can prove the accepted specs still hold, but that change deliberately did not touch .github/workflows. Until CI runs it, a regression in a spec'd behaviour is only caught when an agent or person happens to run the command.

Acceptance criteria of TASK-38:
- [ ] #1 A CI job runs `node plugins/lifecycle/bin/check-specs.mjs` from the repository root on every pull request
- [ ] #2 The job fails the pull request when the command exits non-zero
- [ ] #3 The job's log shows the per-scenario pass/fail lines

### TASK-315: Run macOS-only desktop tests in CI for PRs and the jk branch
Review note from PR #83 (OpenSpec change hide-dock-icon-in-background-tests). In .github/workflows/ci.yml the desktop core job runs on ubuntu-latest for pull_request events and on macos-latest only for push events, and push triggers only on `main`. PRs target `jk`, so macOS-only tests never run in CI for this branch. Examples: the Dock icon tests in apps/desktop/tests/core/app-lifecycle.spec.ts ("hides the dock icon in background test mode", "keeps the dock icon when PI_APP_TEST_MODE is ...") skip on Linux, so CI never exercises them. The change's design.md also says macOS push runs cover them, which is not true for jk. The nightly desktop-core-trend.yml job runs on macos-latest; check whether it covers jk. Decide how macOS-only checks should get CI coverage (for example a push trigger on jk, or a macOS shard for PRs that touch these tests).

Acceptance criteria of TASK-315:
- [ ] #1 Some CI run on macOS exercises the macOS-only desktop tests for changes merged into jk
- [ ] #2 The PR or push CI log shows the Dock icon tests running (not skipped) on macOS

### TASK-314: Root Electron install check makes Electron system libraries an install prerequisite on Linux
Review NOTE from PR #80 (TASK-310). The root postinstall now starts the Electron binary, so `pnpm install` fails on a Linux machine that lacks Electron's runtime libraries (measured in design on bare node:22-bookworm: missing libnspr4.so). That includes jobs that never launch Electron, such as the website build and release metadata jobs. ubuntu-latest has the libraries today, but there is no CI run on the fork to confirm. Consider skipping the binary probe (keeping the file checks) where Electron is not needed, for example via an env flag in those jobs, or confirm the hosted runners keep passing.

2026-12-27, review note from PR #280 (TASK-470.3, change plan-and-api-key-credentials): PRs into jk run only the Fork CI workflow (.github/workflows/fork-ci.yml: pnpm check, ios lint, lifecycle tests, openspec validate). The ci.yml Linux "Desktop Core (n/4)" shards never start on a PR, so no Electron e2e test runs on Linux for any desktop PR. Concrete gap: apps/desktop/tests/core/provider-api-keys.spec.ts and the Linux password-store=basic test switch plus the basic_text refusal (secure API key storage) ran only on macOS locally.
<!-- SECTION:NOTES:END -->
