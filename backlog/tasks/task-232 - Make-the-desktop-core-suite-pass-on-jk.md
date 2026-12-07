---
id: TASK-232
title: Make the desktop core suite pass on jk
status: To Do
assignee: []
created_date: '2026-12-07T16:23:47Z'
labels:
  - desktop
  - tests
  - ci
dependencies: []
references:
  - apps/desktop/tests/core
  - docs/ci-baseline.md
  - https://github.com/jkirsteins/pi-gui/pull/49
priority: high
type: bug
ordinal: 239000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the full desktop core suite (`pnpm --dir apps/desktop run test:e2e:core`) does not pass on `jk`. TASK-147's change (PR #49) has a scenario that requires the whole suite to pass, and TASK-214 runs the suite too, so neither can finish until it is green. Broken tests also hide new regressions.

Found 2026-12-07 by the TASK-147 implementer. It ran the failing tests on a clean worktree of base commit 77789694 (without TASK-147's change), and these 8 fail there too:
- claude-code-check (2 tests)
- enabled-model-globs
- mentions-diff
- model-scope-toggle
- notifications.spec.ts:196
- smoke "aligns workspace names..."
- turn-changes-card.spec.ts:69

Some may fail only under heavy machine load (many pi-gui threads run at once on this machine). Fix the real cause (a missing readiness wait, an ordering bug, or a product bug), not with sleeps or longer timeouts. If a test is wrong, fix the test; if the product is wrong, fix the product.

Also found: GitHub Actions has never run in this repository (0 workflow runs although Actions is enabled; PRs #49 and #50 show no checks). Not part of this task, but it means the suite is not checked anywhere except locally.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Each of the 8 listed tests passes on jk, run on its own
- [ ] #2 The full desktop core suite passes on jk in one local run
- [ ] #3 Each fix addresses the cause of the failure; no test is skipped, deleted or given a longer timeout to make it pass
<!-- AC:END -->
