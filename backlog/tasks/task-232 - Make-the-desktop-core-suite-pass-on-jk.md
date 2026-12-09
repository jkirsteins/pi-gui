---
id: TASK-232
title: Make the desktop core suite pass on jk
status: Done
assignee: []
created_date: '2026-12-07T16:23:47Z'
updated_date: '2026-12-08T09:26:28Z'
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
- [x] #1 Each of the 8 listed tests passes on jk, run on its own
- [x] #2 The full desktop core suite passes on jk in one local run (run once, by the gate); any failure it finds is investigated and re-run individually, not by re-running the full suite
- [x] #3 Each fix addresses the cause of the failure; no test is skipped or given a longer timeout to make it pass
- [x] #4 A test that is truly flaky and cannot be fixed may be deleted, with the reason given in the pull request description
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: fix-desktop-core-suite. User decisions (2026-12-07): investigate each failing test individually and re-run only that test; the full core suite runs once, at the gate. Flaky tests may be dropped only with recorded evidence verified by an independent reviewer. Follow-up for hard-coded model ids filed as TASK-235.

2026-12-07: user asked to simplify. No guard checks and no dropped-tests bookkeeping. The goal is only relevant tests that all pass.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged PR #55 (merge commit 939eed35) into jk. Fixed 8 broken desktop core tests (claude-code-check x2, enabled-model-globs, model-scope-toggle, notifications waiting mark, smoke sidebar indent, mentions-diff, turn-changes-card) and one product bug: RuntimeSupervisor now leaves hidden inline extensions out of the extension list (new driver test runtime-hidden-extensions). Full core suite passed once: 575/575. No tests deleted, skipped, or given longer timeouts or sleeps. persistence.spec.ts:53 passed in the full run.
<!-- SECTION:FINAL_SUMMARY:END -->
