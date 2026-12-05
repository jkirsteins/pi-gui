---
id: TASK-35
title: Run GitHub Actions CI on the fork for pull requests into jk
status: To Do
assignee: []
created_date: '2026-12-05T18:06:00Z'
updated_date: '2026-12-05T19:20:15Z'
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
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-05: Actions are enabled on the fork and ci.yml triggers on pull_request, but no check ran on PR 1. Forks need their workflows switched on once in the repository's Actions tab.
<!-- SECTION:NOTES:END -->
