---
id: TASK-315
title: Run macOS-only desktop tests in CI for PRs and the jk branch
status: To Do
assignee: []
created_date: '2026-12-10T22:52:26Z'
updated_date: '2026-12-13T17:15:46Z'
labels:
  - ci
  - macos
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/83
  - .github/workflows/ci.yml
  - apps/desktop/tests/core/app-lifecycle.spec.ts
priority: low
type: chore
ordinal: 336000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review note from PR #83 (OpenSpec change hide-dock-icon-in-background-tests). In .github/workflows/ci.yml the desktop core job runs on ubuntu-latest for pull_request events and on macos-latest only for push events, and push triggers only on `main`. PRs target `jk`, so macOS-only tests never run in CI for this branch. Examples: the Dock icon tests in apps/desktop/tests/core/app-lifecycle.spec.ts ("hides the dock icon in background test mode", "keeps the dock icon when PI_APP_TEST_MODE is ...") skip on Linux, so CI never exercises them. The change's design.md also says macOS push runs cover them, which is not true for jk. The nightly desktop-core-trend.yml job runs on macos-latest; check whether it covers jk. Decide how macOS-only checks should get CI coverage (for example a push trigger on jk, or a macOS shard for PRs that touch these tests).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Some CI run on macOS exercises the macOS-only desktop tests for changes merged into jk
- [ ] #2 The PR or push CI log shows the Dock icon tests running (not skipped) on macOS
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:15:46Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-35, which now carries this task's full text in its notes.

---
<!-- COMMENTS:END -->
